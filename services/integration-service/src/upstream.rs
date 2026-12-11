use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde_json::Value;

use crate::request_log::RequestLog;

const MAX_BODY_BYTES: usize = 4 * 1024 * 1024;

#[derive(Debug, Clone, PartialEq)]
pub enum FetchError {
    Timeout,
    Network(String),
    Invalid(String),
}

impl FetchError {
    pub fn code(&self) -> &'static str {
        match self {
            Self::Timeout => "timeout",
            Self::Network(_) => "network_error",
            Self::Invalid(_) => "invalid_response",
        }
    }
}

impl std::fmt::Display for FetchError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Timeout => write!(f, "timeout"),
            Self::Network(e) => write!(f, "network: {e}"),
            Self::Invalid(e) => write!(f, "invalid response: {e}"),
        }
    }
}

#[derive(Debug, Clone)]
pub struct Resp {
    pub status: u16,
    pub body: Value,
    pub retry_after: Option<String>,
}

impl Resp {
    pub fn ok(&self) -> bool {
        (200..300).contains(&self.status)
    }
}

#[derive(Default, Clone, Debug)]
struct PartnerFault {
    down_until: Option<Instant>,
    latency_ms: u64,
    status_code: Option<u16>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PartnerFaultSnapshot {
    pub down: bool,
    pub latency_ms: u64,
    pub status_code: Option<u16>,
}

#[derive(Default)]
pub struct Faults(Mutex<HashMap<String, PartnerFault>>);

impl Faults {
    pub fn set(&self, upstream: &str, for_: Duration) {
        let mut m = self.0.lock().unwrap_or_else(|e| e.into_inner());
        let entry = m.entry(upstream.to_string()).or_default();
        entry.down_until = Some(Instant::now() + for_);
    }

    pub fn set_at_least(&self, upstream: &str, for_: Duration) {
        let target = Instant::now() + for_;
        let mut m = self.0.lock().unwrap_or_else(|e| e.into_inner());
        let entry = m.entry(upstream.to_string()).or_default();
        entry.down_until = Some(entry.down_until.map_or(target, |cur| cur.max(target)));
    }

    pub fn set_partner(
        &self,
        upstream: &str,
        down: Option<bool>,
        for_: Duration,
        latency_ms: Option<u64>,
        status_code: Option<Option<u16>>,
    ) {
        let mut m = self.0.lock().unwrap_or_else(|e| e.into_inner());
        let entry = m.entry(upstream.to_string()).or_default();
        if let Some(d) = down {
            entry.down_until = d.then(|| Instant::now() + for_);
        }
        if let Some(ms) = latency_ms {
            entry.latency_ms = ms;
        }
        if let Some(code) = status_code {
            entry.status_code = code;
        }
    }

    pub fn clear(&self) {
        self.0.lock().unwrap_or_else(|e| e.into_inner()).clear();
    }

    pub fn is_down(&self, upstream: &str) -> bool {
        self.0
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .get(upstream)
            .and_then(|f| f.down_until)
            .is_some_and(|t| t > Instant::now())
    }

    pub fn latency_ms(&self, upstream: &str) -> u64 {
        self.0
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .get(upstream)
            .map(|f| f.latency_ms)
            .unwrap_or(0)
    }

    pub fn status_code(&self, upstream: &str) -> Option<u16> {
        self.0
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .get(upstream)
            .and_then(|f| f.status_code)
    }

    pub fn snapshot(&self, upstream: &str) -> PartnerFaultSnapshot {
        let now = Instant::now();
        self.0
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .get(upstream)
            .map(|f| PartnerFaultSnapshot {
                down: f.down_until.is_some_and(|t| t > now),
                latency_ms: f.latency_ms,
                status_code: f.status_code,
            })
            .unwrap_or(PartnerFaultSnapshot {
                down: false,
                latency_ms: 0,
                status_code: None,
            })
    }

    pub fn down(&self) -> Vec<String> {
        let now = Instant::now();
        let mut v: Vec<String> = self
            .0
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .iter()
            .filter(|(_, f)| f.down_until.is_some_and(|t| t > now))
            .map(|(k, _)| k.clone())
            .collect();
        v.sort();
        v
    }
}

pub fn log_path(url: &str) -> String {
    reqwest::Url::parse(url)
        .map(|u| u.path().to_string())
        .unwrap_or_else(|_| "?".into())
}

pub fn log_call(
    service: &str,
    method: &str,
    path: &str,
    status: &str,
    ms: u64,
    attempt: u8,
    mode: &str,
) {
    tracing::info!(target: "outbound", service, method, path, status, ms, attempt, mode);
}

pub fn jitter() -> Duration {
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.subsec_nanos())
        .unwrap_or(0);
    jitter_from(nanos)
}

fn jitter_from(nanos: u32) -> Duration {
    Duration::from_millis(200 + (nanos % 400) as u64)
}

#[derive(Clone)]
pub struct Client {
    http: reqwest::Client,
    timeout: Duration,
    log: Option<Arc<RequestLog>>,
}

impl Client {
    pub fn new(timeout_ms: u64) -> Self {
        let timeout = Duration::from_millis(timeout_ms);
        let http = reqwest::Client::builder()
            .timeout(timeout)
            .connect_timeout(timeout)
            .user_agent("kotasiaga-integration/0.1 (TST x PWAM student project)")
            .build()
            .expect("reqwest client");
        Self {
            http,
            timeout,
            log: None,
        }
    }

    pub fn with_log(mut self, log: Arc<RequestLog>) -> Self {
        self.log = Some(log);
        self
    }

    #[allow(clippy::too_many_arguments)]
    pub fn record_call(
        &self,
        service: &str,
        method: &str,
        path: &str,
        status: &str,
        ms: u64,
        attempt: u8,
        mode: &str,
    ) {
        log_call(service, method, path, status, ms, attempt, mode);
        if let Some(log) = &self.log {
            log.record("out", service, method, path, status, ms, mode, attempt);
        }
    }

    async fn once(
        &self,
        method: &reqwest::Method,
        url: &str,
        headers: &[(&str, String)],
        body: Option<&Value>,
    ) -> Result<Resp, FetchError> {
        let mut req = self
            .http
            .request(method.clone(), url)
            .timeout(self.timeout)
            .header("Accept", "application/json");
        for (k, v) in headers {
            req = req.header(*k, v.as_str());
        }
        if let Some(b) = body {
            req = req.json(b);
        }
        let net = |e: reqwest::Error| {
            if e.is_timeout() {
                FetchError::Timeout
            } else {
                FetchError::Network(e.to_string())
            }
        };
        let res = req.send().await.map_err(net)?;
        let status = res.status().as_u16();
        let retry_after = res
            .headers()
            .get("retry-after")
            .and_then(|v| v.to_str().ok())
            .map(str::to_string);
        if res
            .content_length()
            .is_some_and(|n| n as usize > MAX_BODY_BYTES)
        {
            return Err(FetchError::Invalid("body too large".into()));
        }
        let bytes = res.bytes().await.map_err(net)?;
        if bytes.len() > MAX_BODY_BYTES {
            return Err(FetchError::Invalid("body too large".into()));
        }
        let body = if bytes.is_empty() {
            Value::Null
        } else {
            match serde_json::from_slice(&bytes) {
                Ok(v) => v,
                Err(e) if (200..300).contains(&status) => {
                    return Err(FetchError::Invalid(format!("not JSON: {e}")));
                }
                Err(_) => Value::Null,
            }
        };
        Ok(Resp {
            status,
            body,
            retry_after,
        })
    }

    #[allow(clippy::too_many_arguments)]
    pub async fn send(
        &self,
        service: &str,
        method: reqwest::Method,
        url: &str,
        headers: &[(&str, String)],
        body: Option<&Value>,
        retry: bool,
        faults: &Faults,
    ) -> Result<Resp, FetchError> {
        let path = log_path(url);
        let delay = faults.latency_ms(service);
        let timeout_ms = self.timeout.as_millis() as u64;
        if faults.is_down(service) {
            let slept = delay.min(timeout_ms);
            if slept > 0 {
                tokio::time::sleep(Duration::from_millis(slept)).await;
            }
            self.record_call(
                service,
                method.as_str(),
                &path,
                "simulated_down",
                slept,
                1,
                "mock",
            );
            return Err(FetchError::Network("simulated outage (mock fault)".into()));
        }
        if let Some(code) = faults.status_code(service) {
            let slept = delay.min(timeout_ms);
            if slept > 0 {
                tokio::time::sleep(Duration::from_millis(slept)).await;
            }
            self.record_call(
                service,
                method.as_str(),
                &path,
                &code.to_string(),
                slept,
                1,
                "mock",
            );
            return Ok(Resp {
                status: code,
                body: serde_json::json!({
                    "error": {
                        "code": "upstream_unavailable",
                        "message": format!("simulated HTTP {code} (mock fault)")
                    }
                }),
                retry_after: None,
            });
        }
        let mut attempt = 1u8;
        loop {
            let started = Instant::now();
            let res = if delay > 0 {
                match tokio::time::timeout(self.timeout, async {
                    tokio::time::sleep(Duration::from_millis(delay)).await;
                    self.once(&method, url, headers, body).await
                })
                .await
                {
                    Ok(r) => r,
                    Err(_) => Err(FetchError::Timeout),
                }
            } else {
                self.once(&method, url, headers, body).await
            };
            let ms = started.elapsed().as_millis() as u64;
            let (status, again) = match &res {
                Ok(r) => (r.status.to_string(), r.status >= 500),
                Err(FetchError::Timeout) => ("timeout".into(), true),
                Err(FetchError::Network(_)) => ("network_error".into(), true),
                Err(FetchError::Invalid(_)) => ("invalid".into(), false),
            };
            self.record_call(
                service,
                method.as_str(),
                &path,
                &status,
                ms,
                attempt,
                "live",
            );
            if again && retry && attempt == 1 {
                attempt += 1;
                tokio::time::sleep(jitter()).await;
                continue;
            }
            return res;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Arc;
    use std::sync::atomic::{AtomicU32, Ordering};

    async fn serve(app: axum::Router) -> String {
        let l = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let a = l.local_addr().unwrap();
        tokio::spawn(async move { axum::serve(l, app).await.unwrap() });
        format!("http://{a}")
    }

    fn counting(status: axum::http::StatusCode) -> (axum::Router, Arc<AtomicU32>) {
        let hits = Arc::new(AtomicU32::new(0));
        let h = hits.clone();
        let app = axum::Router::new().route(
            "/x",
            axum::routing::any(move || {
                let h = h.clone();
                async move {
                    h.fetch_add(1, Ordering::SeqCst);
                    (
                        status,
                        axum::Json(serde_json::json!({"error": {"code": "x"}})),
                    )
                }
            }),
        );
        (app, hits)
    }

    #[tokio::test]
    async fn retries_once_on_5xx() {
        let (app, hits) = counting(axum::http::StatusCode::BAD_GATEWAY);
        let base = serve(app).await;
        let r = Client::new(2000)
            .send(
                "t",
                reqwest::Method::GET,
                &format!("{base}/x"),
                &[],
                None,
                true,
                &Faults::default(),
            )
            .await
            .unwrap();
        assert_eq!(r.status, 502);
        assert_eq!(hits.load(Ordering::SeqCst), 2);
    }

    #[tokio::test]
    async fn never_retries_4xx_or_unsafe_calls() {
        let (app, hits) = counting(axum::http::StatusCode::UNAUTHORIZED);
        let base = serve(app).await;
        let c = Client::new(2000);
        let r = c
            .send(
                "t",
                reqwest::Method::GET,
                &format!("{base}/x"),
                &[],
                None,
                true,
                &Faults::default(),
            )
            .await
            .unwrap();
        assert_eq!(r.status, 401);
        assert_eq!(hits.load(Ordering::SeqCst), 1);
        let (app, hits) = counting(axum::http::StatusCode::SERVICE_UNAVAILABLE);
        let base = serve(app).await;
        c.send(
            "t",
            reqwest::Method::POST,
            &format!("{base}/x"),
            &[],
            None,
            false,
            &Faults::default(),
        )
        .await
        .unwrap();
        assert_eq!(hits.load(Ordering::SeqCst), 1);
    }

    #[tokio::test]
    async fn times_out_after_two_attempts() {
        let hits = Arc::new(AtomicU32::new(0));
        let h = hits.clone();
        let app = axum::Router::new().route(
            "/slow",
            axum::routing::get(move || {
                let h = h.clone();
                async move {
                    h.fetch_add(1, Ordering::SeqCst);
                    tokio::time::sleep(Duration::from_secs(5)).await;
                    "late"
                }
            }),
        );
        let base = serve(app).await;
        let started = Instant::now();
        let r = Client::new(500)
            .send(
                "t",
                reqwest::Method::GET,
                &format!("{base}/slow"),
                &[],
                None,
                true,
                &Faults::default(),
            )
            .await;
        assert_eq!(r.unwrap_err(), FetchError::Timeout);
        assert_eq!(hits.load(Ordering::SeqCst), 2);
        assert!(started.elapsed() < Duration::from_secs(3));
    }

    #[tokio::test]
    async fn retries_once_on_network_error() {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        let accepted = Arc::new(AtomicU32::new(0));
        let a = accepted.clone();
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                a.fetch_add(1, Ordering::SeqCst);
                drop(stream);
            }
        });
        let started = Instant::now();
        let r = Client::new(2000)
            .send(
                "t",
                reqwest::Method::GET,
                &format!("http://{addr}/x"),
                &[],
                None,
                true,
                &Faults::default(),
            )
            .await;
        assert!(matches!(r, Err(FetchError::Network(_))), "{r:?}");
        assert_eq!(accepted.load(Ordering::SeqCst), 2);
        assert!(started.elapsed() >= Duration::from_millis(200));
    }

    #[test]
    fn jitter_stays_within_200_to_600_ms() {
        for n in [0u32, 1, 199, 399, 400, 401, 999_999_999, u32::MAX] {
            let d = jitter_from(n);
            assert!(
                d >= Duration::from_millis(200) && d < Duration::from_millis(600),
                "{n}: {d:?}"
            );
        }
        for _ in 0..1000 {
            let d = jitter();
            assert!(d >= Duration::from_millis(200) && d < Duration::from_millis(600));
        }
    }

    #[tokio::test]
    async fn faults_short_circuit() {
        let f = Faults::default();
        f.set("tourism", Duration::from_secs(30));
        assert!(f.is_down("tourism"));
        assert_eq!(f.down(), vec!["tourism".to_string()]);
        let r = Client::new(500)
            .send(
                "tourism",
                reqwest::Method::GET,
                "http://127.0.0.1:9/x",
                &[],
                None,
                true,
                &f,
            )
            .await;
        assert!(matches!(r, Err(FetchError::Network(_))));
        f.clear();
        assert!(!f.is_down("tourism"));
    }

    #[test]
    fn set_at_least_does_not_shorten_existing_outage() {
        let f = Faults::default();
        f.set("tourism", Duration::from_secs(3600));
        let before =
            f.0.lock()
                .unwrap()
                .get("tourism")
                .and_then(|e| e.down_until)
                .unwrap();
        f.set_at_least("tourism", Duration::from_secs(20));
        let after =
            f.0.lock()
                .unwrap()
                .get("tourism")
                .and_then(|e| e.down_until)
                .unwrap();
        assert_eq!(after, before);
        f.set_at_least("health", Duration::from_secs(20));
        assert!(f.is_down("health"));
    }

    #[test]
    fn log_path_drops_query() {
        assert_eq!(
            log_path("https://x.test/api/feed?api_key=secret"),
            "/api/feed"
        );
    }
}
