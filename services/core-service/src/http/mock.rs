//! Demo controls, mounted only when MOCK_MODE=true (otherwise these paths are 404).

use axum::Json;
use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use chrono::{Duration, Utc};
use serde::{Deserialize, Serialize};

use super::envelope::{Envelope, Meta};
use super::error::{ApiError, ErrorCode};
use super::params;
use crate::AppState;
use crate::adapters::partners::{HEALTH, TOURISM};
use crate::mock::{
    CorePartnerMode, CorePartnersMockState, DisasterInputKind, MockState, SCENARIOS,
};
use crate::reports::{Category, Report, ReportStatus};
use crate::request_log::RequestsPage;
use crate::risk::grid::CellId;
use crate::risk::inputs::Storm;
use crate::verification::{Vote, VoteError};

fn not_found() -> ApiError {
    ApiError::new(ErrorCode::NotFound, "Endpoint tidak ditemukan")
}

fn bad_json(e: axum::extract::rejection::JsonRejection) -> ApiError {
    ApiError::new(ErrorCode::ValidationError, format!("Body tidak valid: {e}"))
}

fn meta_from(s: &crate::engine::Snapshot) -> Meta {
    Meta {
        seq: s.seq,
        updated_at: s.updated_at,
        source: s.source,
        stale: s.stale,
        reset: None,
    }
}

fn mock_state_for(
    st: &AppState,
    s: &crate::engine::Snapshot,
) -> Result<MockState, ApiError> {
    let mut data = s.mock.clone().ok_or_else(not_found)?;
    data.partners = Some(CorePartnersMockState {
        tourism: CorePartnerMode {
            mode: if st.partners.is_mock(TOURISM) {
                "mock"
            } else {
                "live"
            },
            live_configured: st.partners.live_configured(TOURISM),
        },
        health: CorePartnerMode {
            mode: if st.partners.is_mock(HEALTH) {
                "mock"
            } else {
                "live"
            },
            live_configured: st.partners.live_configured(HEALTH),
        },
    });
    Ok(data)
}

/// Reads the published snapshot only: never takes the writer lock and never changes state.
fn envelope(st: &AppState) -> Result<Json<Envelope<MockState>>, ApiError> {
    let s = st.engine.snapshot();
    let data = mock_state_for(st, &s)?;
    Ok(Json(Envelope {
        data,
        meta: meta_from(&s),
    }))
}

pub async fn state(State(st): State<AppState>) -> Result<Json<Envelope<MockState>>, ApiError> {
    envelope(&st)
}

pub async fn requests(
    State(st): State<AppState>,
    Query(q): Query<params::Query>,
) -> Result<Json<Envelope<RequestsPage>>, ApiError> {
    if !st.engine.mock_enabled() {
        return Err(not_found());
    }
    let since_id = params::int_opt(&q, "since_id", 0, i64::MAX)?.unwrap_or(0) as u64;
    let limit = params::int_opt(&q, "limit", 1, 200)?.unwrap_or(100) as usize;
    let s = st.engine.snapshot();
    Ok(Json(Envelope {
        data: st.requests.list(since_id, limit),
        meta: meta_from(&s),
    }))
}

#[derive(Deserialize)]
pub struct ScenarioRequest {
    name: String,
    lat: Option<f64>,
    lon: Option<f64>,
    upstream: Option<String>,
}

pub async fn scenario(
    State(st): State<AppState>,
    body: Result<Json<ScenarioRequest>, axum::extract::rejection::JsonRejection>,
) -> Result<(StatusCode, Json<Envelope<MockState>>), ApiError> {
    if !st.engine.mock_enabled() {
        return Err(not_found());
    }
    let Json(req) = body.map_err(bad_json)?;
    if !SCENARIOS.contains(&req.name.as_str()) {
        return Err(ApiError::new(
            ErrorCode::ValidationError,
            format!("name harus salah satu dari: {}", SCENARIOS.join(", ")),
        ));
    }
    let at = match (req.lat, req.lon) {
        (Some(lat), Some(lon)) => {
            CellId::of(lat, lon).ok_or_else(|| {
                ApiError::new(ErrorCode::ValidationError, "Lokasi di luar wilayah layanan")
            })?;
            Some((lat, lon))
        }
        (None, None) => None,
        _ => {
            return Err(ApiError::new(
                ErrorCode::ValidationError,
                "lat dan lon harus diisi bersama",
            ));
        }
    };
    let now = Utc::now();
    st.engine
        .update_mock(now, |g, w| {
            g.scenario_on(w, &req.name, at, req.upstream.as_deref(), now)
        })
        .ok_or_else(not_found)?
        .map_err(|m| ApiError::new(ErrorCode::ValidationError, m))?;
    tracing::info!(scenario = req.name, "mock scenario triggered");
    Ok((StatusCode::ACCEPTED, envelope(&st)?))
}

#[derive(Deserialize)]
pub struct ControlRequest {
    paused: Option<bool>,
    auto_faults: Option<bool>,
    auto_rain: Option<bool>,
    tick_interval_ms: Option<u64>,
}

pub async fn control(
    State(st): State<AppState>,
    body: Result<Json<ControlRequest>, axum::extract::rejection::JsonRejection>,
) -> Result<Json<Envelope<MockState>>, ApiError> {
    if !st.engine.mock_enabled() {
        return Err(not_found());
    }
    let Json(req) = body.map_err(bad_json)?;
    let now = Utc::now();
    st.engine
        .update_mock(now, |g, _| {
            g.set_control(
                req.paused,
                req.auto_faults,
                req.auto_rain,
                req.tick_interval_ms,
            )
        })
        .ok_or_else(not_found)?
        .map_err(|m| ApiError::new(ErrorCode::ValidationError, m))?;
    tracing::info!(
        paused = ?req.paused,
        auto_faults = ?req.auto_faults,
        auto_rain = ?req.auto_rain,
        tick_interval_ms = ?req.tick_interval_ms,
        "mock control updated"
    );
    envelope(&st)
}

#[derive(Default, Deserialize)]
pub struct StepRequest {
    steps: Option<u32>,
}

pub async fn step(
    State(st): State<AppState>,
    body: axum::body::Bytes,
) -> Result<Json<Envelope<MockState>>, ApiError> {
    if !st.engine.mock_enabled() {
        return Err(not_found());
    }
    let req: StepRequest = if body.iter().all(u8::is_ascii_whitespace) {
        StepRequest::default()
    } else {
        serde_json::from_slice(&body).map_err(|e| {
            ApiError::new(ErrorCode::ValidationError, format!("Body tidak valid: {e}"))
        })?
    };
    let steps = req.steps.unwrap_or(1);
    if !(1..=50).contains(&steps) {
        return Err(ApiError::new(
            ErrorCode::ValidationError,
            "steps harus antara 1 dan 50",
        ));
    }
    let engine = st.engine.clone();
    let base_now = Utc::now();
    let ok = tokio::task::spawn_blocking(move || {
        for i in 0..steps {
            let now = base_now + Duration::milliseconds(i as i64);
            if engine.update_mock(now, |g, w| g.step(w, now)).is_none() {
                return false;
            }
        }
        true
    })
    .await
    .map_err(|_| ApiError::new(ErrorCode::UpstreamUnavailable, "Simulator step gagal"))?;
    if !ok {
        return Err(not_found());
    }
    tracing::info!(steps, "mock simulator stepped");
    envelope(&st)
}

#[derive(Deserialize)]
pub struct StormInput {
    lat: f64,
    lon: f64,
    radius_m: Option<f64>,
    peak_mm_h: Option<f64>,
    duration_s: Option<i64>,
}

#[derive(Deserialize)]
pub struct WeatherInputRequest {
    rain_mm_h: f64,
    temperature_offset_c: Option<f64>,
    #[serde(default)]
    clear_storm: bool,
    storm: Option<StormInput>,
}

pub async fn set_weather(
    State(st): State<AppState>,
    body: Result<Json<WeatherInputRequest>, axum::extract::rejection::JsonRejection>,
) -> Result<Json<Envelope<MockState>>, ApiError> {
    if !st.engine.mock_enabled() {
        return Err(not_found());
    }
    let Json(req) = body.map_err(bad_json)?;
    let now = Utc::now();
    let storm = match req.storm {
        Some(s) => {
            CellId::of(s.lat, s.lon).ok_or_else(|| {
                ApiError::new(
                    ErrorCode::ValidationError,
                    "Lokasi badai di luar wilayah layanan",
                )
            })?;
            let duration_s = s.duration_s.unwrap_or(120);
            if !(30..=3600).contains(&duration_s) {
                return Err(ApiError::new(
                    ErrorCode::ValidationError,
                    "storm.duration_s harus antara 30 dan 3600",
                ));
            }
            Some(Storm {
                lat: s.lat,
                lon: s.lon,
                radius_m: s.radius_m.unwrap_or(2000.0),
                peak_mm_h: s.peak_mm_h.unwrap_or(40.0),
                ends_at: now + Duration::seconds(duration_s),
            })
        }
        None => None,
    };
    st.engine
        .update_mock(now, |g, w| {
            g.set_weather_input(
                w,
                req.rain_mm_h,
                req.temperature_offset_c,
                req.clear_storm,
                storm,
                now,
            )
        })
        .ok_or_else(not_found)?
        .map_err(|m| ApiError::new(ErrorCode::ValidationError, m))?;
    tracing::info!(rain_mm_h = req.rain_mm_h, "mock weather input applied");
    envelope(&st)
}

#[derive(Deserialize)]
pub struct ReportInputRequest {
    category: String,
    lat: f64,
    lon: f64,
    severity: Option<u8>,
    description: Option<String>,
}

#[derive(Serialize)]
pub struct ReportInputResponse {
    report_id: String,
    status: ReportStatus,
    report: Report,
    state: MockState,
}

pub async fn inject_report(
    State(st): State<AppState>,
    body: Result<Json<ReportInputRequest>, axum::extract::rejection::JsonRejection>,
) -> Result<(StatusCode, Json<Envelope<ReportInputResponse>>), ApiError> {
    if !st.engine.mock_enabled() {
        return Err(not_found());
    }
    let Json(req) = body.map_err(bad_json)?;
    let category = Category::parse(&req.category).ok_or_else(|| {
        ApiError::new(
            ErrorCode::ValidationError,
            "category harus flood, accident, road_damage, road_closure, atau event_crowd",
        )
    })?;
    let severity = req.severity.unwrap_or(2);
    let now = Utc::now();
    let report = st
        .engine
        .update_mock(now, |g, w| {
            g.inject_report(
                w,
                category,
                (req.lat, req.lon),
                severity,
                req.description,
                now,
            )
        })
        .ok_or_else(not_found)?
        .map_err(|m| ApiError::new(ErrorCode::ValidationError, m))?;
    let s = st.engine.snapshot();
    let state = mock_state_for(&st, &s)?;
    tracing::info!(report_id = %report.id, category = report.category.as_str(), "mock report injected");
    Ok((
        StatusCode::CREATED,
        Json(Envelope {
            data: ReportInputResponse {
                report_id: report.id.clone(),
                status: report.status,
                report,
                state,
            },
            meta: meta_from(&s),
        }),
    ))
}

#[derive(Deserialize)]
pub struct VoteInputRequest {
    vote: String,
    count: Option<u32>,
}

#[derive(Serialize)]
pub struct VoteInputResponse {
    report_id: String,
    votes_applied: u32,
    status: ReportStatus,
    confirm_count: u32,
    dispute_count: u32,
    state: MockState,
}

pub async fn inject_report_vote(
    State(st): State<AppState>,
    Path(id): Path<String>,
    body: Result<Json<VoteInputRequest>, axum::extract::rejection::JsonRejection>,
) -> Result<Json<Envelope<VoteInputResponse>>, ApiError> {
    if !st.engine.mock_enabled() {
        return Err(not_found());
    }
    let Json(req) = body.map_err(bad_json)?;
    let vote = Vote::parse(&req.vote).ok_or_else(|| {
        ApiError::new(
            ErrorCode::ValidationError,
            "vote harus confirm atau dispute",
        )
    })?;
    let count = req.count.unwrap_or(1);
    if !(1..=20).contains(&count) {
        return Err(ApiError::new(
            ErrorCode::ValidationError,
            "count harus antara 1 dan 20",
        ));
    }
    let now = Utc::now();
    let (report, votes_applied) = st
        .engine
        .update_mock(now, |g, w| g.inject_report_vote(w, &id, vote, count, now))
        .ok_or_else(not_found)?
        .map_err(|e| match e {
            VoteError::NotFound => ApiError::new(ErrorCode::NotFound, "Laporan tidak ditemukan"),
            VoteError::NotWaiting => ApiError::new(
                ErrorCode::Conflict,
                "Laporan sudah tidak dalam status waiting",
            ),
            VoteError::OwnReport => {
                ApiError::new(ErrorCode::Forbidden, "Tidak bisa memilih sendiri")
            }
            VoteError::AlreadyVoted => {
                ApiError::new(ErrorCode::Conflict, "Pemilih sudah memberikan suara")
            }
        })?;
    let s = st.engine.snapshot();
    let state = mock_state_for(&st, &s)?;
    tracing::info!(
        report_id = %report.id,
        vote = vote.as_str(),
        votes_applied,
        status = report.status.as_str(),
        "mock votes injected"
    );
    Ok(Json(Envelope {
        data: VoteInputResponse {
            report_id: report.id,
            votes_applied,
            status: report.status,
            confirm_count: report.confirm_count,
            dispute_count: report.dispute_count,
            state,
        },
        meta: meta_from(&s),
    }))
}

#[derive(Deserialize)]
pub struct DisasterInputRequest {
    action: Option<String>,
    kind: Option<String>,
    lat: Option<f64>,
    lon: Option<f64>,
    id: Option<String>,
    duration_s: Option<i64>,
}

#[derive(Serialize)]
pub struct DisasterInputResponse {
    action: String,
    id: Option<String>,
    kind: Option<String>,
    cleared: usize,
    state: MockState,
}

pub async fn inject_disaster(
    State(st): State<AppState>,
    body: Result<Json<DisasterInputRequest>, axum::extract::rejection::JsonRejection>,
) -> Result<Json<Envelope<DisasterInputResponse>>, ApiError> {
    if !st.engine.mock_enabled() {
        return Err(not_found());
    }
    let Json(req) = body.map_err(bad_json)?;
    let action = req.action.as_deref().unwrap_or("inject");
    let now = Utc::now();
    let (id, kind_str, cleared) = match action {
        "inject" => {
            let kind_raw = req.kind.as_deref().unwrap_or("flood");
            let kind = DisasterInputKind::parse(kind_raw).ok_or_else(|| {
                ApiError::new(
                    ErrorCode::ValidationError,
                    "kind harus flood, earthquake, fire, haze, wind, volcano, road_closure, atau event_crowd",
                )
            })?;
            let (Some(lat), Some(lon)) = (req.lat, req.lon) else {
                return Err(ApiError::new(
                    ErrorCode::ValidationError,
                    "lat dan lon wajib diisi untuk action=inject",
                ));
            };
            CellId::of(lat, lon).ok_or_else(|| {
                ApiError::new(ErrorCode::ValidationError, "Lokasi di luar wilayah layanan")
            })?;
            let duration_s = req.duration_s.unwrap_or(300);
            if !(30..=3600).contains(&duration_s) {
                return Err(ApiError::new(
                    ErrorCode::ValidationError,
                    "duration_s harus antara 30 dan 3600",
                ));
            }
            let injected_id = st
                .engine
                .update_mock(now, |g, w| {
                    g.inject_disaster(w, kind, lat, lon, duration_s, now)
                })
                .ok_or_else(not_found)?
                .map_err(|m| ApiError::new(ErrorCode::ValidationError, m))?;
            tracing::info!(id = %injected_id, kind = kind.as_str(), "mock disaster/hazard injected");
            (Some(injected_id), Some(kind.as_str().to_string()), 0)
        }
        "clear" => {
            let kind = match req.kind.as_deref() {
                Some(k) => Some(DisasterInputKind::parse(k).ok_or_else(|| {
                    ApiError::new(
                        ErrorCode::ValidationError,
                        "kind harus flood, earthquake, fire, haze, wind, volcano, road_closure, atau event_crowd",
                    )
                })?),
                None => None,
            };
            let n = st
                .engine
                .update_mock(now, |g, w| {
                    g.clear_disaster(w, req.id.as_deref(), kind, now)
                })
                .ok_or_else(not_found)?;
            tracing::info!(cleared = n, id = ?req.id, kind = ?req.kind, "mock disaster/hazard cleared");
            (req.id, kind.map(|k| k.as_str().to_string()), n)
        }
        _ => {
            return Err(ApiError::new(
                ErrorCode::ValidationError,
                "action harus inject atau clear",
            ));
        }
    };
    let s = st.engine.snapshot();
    let state = mock_state_for(&st, &s)?;
    Ok(Json(Envelope {
        data: DisasterInputResponse {
            action: action.to_string(),
            id,
            kind: kind_str,
            cleared,
            state,
        },
        meta: meta_from(&s),
    }))
}

#[derive(Deserialize)]
pub struct UpstreamInputRequest {
    upstream: String,
    down: Option<bool>,
    mode: Option<String>,
    duration_s: Option<i64>,
}

pub async fn set_upstream(
    State(st): State<AppState>,
    body: Result<Json<UpstreamInputRequest>, axum::extract::rejection::JsonRejection>,
) -> Result<Json<Envelope<MockState>>, ApiError> {
    if !st.engine.mock_enabled() {
        return Err(not_found());
    }
    let Json(req) = body.map_err(bad_json)?;
    if req.down.is_none() && req.mode.is_none() {
        return Err(ApiError::new(
            ErrorCode::ValidationError,
            "minimal salah satu dari down atau mode harus diisi",
        ));
    }
    let duration_s = req.duration_s.unwrap_or(3600);
    if !(5..=3600).contains(&duration_s) {
        return Err(ApiError::new(
            ErrorCode::ValidationError,
            "duration_s harus antara 5 dan 3600",
        ));
    }
    let mode_mock = match req.mode.as_deref() {
        None => None,
        Some("mock") => Some(true),
        Some("live") => Some(false),
        Some(_) => {
            return Err(ApiError::new(
                ErrorCode::ValidationError,
                "mode harus live atau mock",
            ));
        }
    };
    let mode_targets: &[&str] = if mode_mock.is_some() {
        match req.upstream.as_str() {
            TOURISM => &[TOURISM],
            HEALTH => &[HEALTH],
            "all" => &[TOURISM, HEALTH],
            _ => {
                return Err(ApiError::new(
                    ErrorCode::ValidationError,
                    "mode hanya mendukung tourism, health, atau all",
                ));
            }
        }
    } else {
        &[]
    };
    if mode_mock == Some(false) {
        for &target in mode_targets {
            if !st.partners.live_configured(target) {
                return Err(ApiError::new(
                    ErrorCode::ValidationError,
                    "base URL mitra belum dikonfigurasi",
                ));
            }
        }
    }
    let now = Utc::now();
    if let Some(down) = req.down {
        st.engine
            .update_mock(now, |g, w| {
                g.set_upstream_fault(w, &req.upstream, down, duration_s, now)
            })
            .ok_or_else(not_found)?
            .map_err(|m| ApiError::new(ErrorCode::ValidationError, m))?;
    }
    if let Some(use_mock) = mode_mock {
        for &target in mode_targets {
            st.partners
                .set_mode(target, use_mock)
                .map_err(|m| ApiError::new(ErrorCode::ValidationError, m))?;
        }
    }
    tracing::info!(
        upstream = %req.upstream,
        down = ?req.down,
        mode = ?req.mode,
        "mock upstream input updated"
    );
    if mode_mock.is_some() || matches!(req.upstream.as_str(), TOURISM | HEALTH | "all") {
        let down_list = st
            .engine
            .snapshot()
            .mock
            .as_ref()
            .map(|m| m.upstreams_down.clone())
            .unwrap_or_default();
        let t_down = down_list.iter().any(|d| d == TOURISM);
        let h_down = down_list.iter().any(|d| d == HEALTH);
        let partners = st.partners.clone();
        let up = st.upstream.clone();
        let target = req.upstream.clone();
        let (tx, rx) = tokio::sync::oneshot::channel();
        tokio::spawn(async move {
            match target.as_str() {
                TOURISM => partners.refresh_tourism(&up, now, t_down).await,
                HEALTH => partners.refresh_health(&up, now, h_down).await,
                "all" => {
                    tokio::join!(
                        partners.refresh_tourism(&up, now, t_down),
                        partners.refresh_health(&up, now, h_down)
                    );
                }
                _ => {}
            }
            let _ = tx.send(());
        });
        let _ = tokio::time::timeout(std::time::Duration::from_millis(2500), rx).await;
    }
    envelope(&st)
}
