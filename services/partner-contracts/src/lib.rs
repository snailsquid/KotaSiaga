use chrono::{DateTime, Duration, Utc};
use serde::Serialize;
use serde_json::{Value, json};

pub const PAGE_LIMIT: usize = 200;
pub const MAX_PAGES: usize = 5;
pub const MAX_ITEMS: usize = PAGE_LIMIT * MAX_PAGES;

pub fn iso(t: DateTime<Utc>) -> String {
    t.format("%Y-%m-%dT%H:%M:%SZ").to_string()
}

pub fn page_query(offset: usize) -> String {
    format!("limit={PAGE_LIMIT}&offset={offset}")
}

#[derive(Default)]
pub struct Paginator {
    items: Vec<Value>,
    seen: std::collections::HashSet<String>,
    received: usize,
    warned: bool,
    total: Option<u64>,
    pages: usize,
    done: bool,
    meta: Option<Value>,
}

impl Paginator {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn next_offset(&self) -> Option<usize> {
        (!self.done && self.pages < MAX_PAGES).then_some(self.received)
    }

    pub fn push(&mut self, page: Value) -> Result<(), String> {
        let list = data_items(&page).ok_or("expected a data array")?;
        let n = list.len();
        self.received += n;
        for item in list {
            let fresh = text(item.get("id"), 64).is_none_or(|id| self.seen.insert(id));
            if fresh {
                self.items.push(item.clone());
            }
        }
        self.pages += 1;
        if let Some(t) = page.pointer("/meta/total").and_then(Value::as_u64) {
            self.total = Some(t);
            if t > MAX_ITEMS as u64 && !self.warned {
                self.warned = true;
                tracing::warn!(
                    total = t,
                    max = MAX_ITEMS,
                    "partner list longer than MAX_ITEMS; the rest is not fetched"
                );
            }
        }
        if self.meta.is_none() {
            self.meta = page.get("meta").cloned();
        }
        let reached = self.total.is_some_and(|t| self.received as u64 >= t);
        if n < PAGE_LIMIT || n == 0 || reached {
            self.done = true;
        }
        Ok(())
    }

    pub fn pages(&self) -> usize {
        self.pages
    }

    pub fn finish(self) -> Value {
        let mut meta = self.meta.unwrap_or_else(|| json!({}));
        if let (Some(t), Some(m)) = (self.total, meta.as_object_mut()) {
            m.insert("total".into(), json!(t));
        }
        json!({ "data": self.items, "meta": meta })
    }
}

pub fn data_items(v: &Value) -> Option<&Vec<Value>> {
    v.get("data")
        .and_then(Value::as_array)
        .or_else(|| v.as_array())
        .or_else(|| v.pointer("/data/items").and_then(Value::as_array))
}

fn invisible(c: char) -> bool {
    matches!(c, '\u{200B}'..='\u{200F}' | '\u{202A}'..='\u{202E}' | '\u{2066}'..='\u{2069}')
}

pub fn text(v: Option<&Value>, max: usize) -> Option<String> {
    let s: String = match v? {
        Value::String(s) => s
            .chars()
            .filter(|c| !c.is_control() && !invisible(*c))
            .take(max)
            .collect(),
        Value::Number(n) => n.to_string(),
        _ => return None,
    };
    let s = s.trim().to_string();
    (!s.is_empty()).then_some(s)
}

fn first<'a>(o: &'a Value, keys: &[&str]) -> Option<&'a Value> {
    keys.iter()
        .find_map(|k| o.pointer(k).filter(|v| !v.is_null()))
}

fn coord(o: &Value, keys: &[&str], lo: f64, hi: f64) -> Option<f64> {
    let v = first(o, keys)?;
    v.as_f64()
        .or_else(|| v.as_str().and_then(|s| s.trim().parse().ok()))
        .filter(|x: &f64| x.is_finite() && (lo..=hi).contains(x))
}

fn time(o: &Value, keys: &[&str]) -> Option<DateTime<Utc>> {
    DateTime::parse_from_rfc3339(first(o, keys)?.as_str()?)
        .ok()
        .map(|t| t.with_timezone(&Utc))
}

fn count(o: &Value, keys: &[&str]) -> Option<u32> {
    first(o, keys)
        .and_then(Value::as_u64)
        .map(|n| n.min(1_000_000) as u32)
}

const LAT: &[&str] = &["/lat", "/latitude", "/location/lat", "/location/latitude"];
const LON: &[&str] = &[
    "/lon",
    "/lng",
    "/longitude",
    "/location/lon",
    "/location/lng",
    "/location/longitude",
];

fn lat_lon(o: &Value) -> Option<(f64, f64)> {
    Some((coord(o, LAT, -90.0, 90.0)?, coord(o, LON, -180.0, 180.0)?))
}

fn mock_meta(now: DateTime<Utc>, seq: i64, total: usize) -> Value {
    json!({"seq": seq, "updated_at": iso(now), "source": "mock", "stale": false, "total": total})
}

fn page_of<T: Clone>(rows: &[T], limit: usize, offset: usize) -> Vec<T> {
    rows.iter()
        .skip(offset)
        .take(limit.clamp(1, PAGE_LIMIT))
        .cloned()
        .collect()
}

pub mod tourism {
    use super::*;

    pub const SERVICE: &str = "tourism";
    pub const PATH: &str = "/feed/destinations";
    pub const CATEGORIES: [&str; 5] = [
        "nature",
        "culture_history",
        "local_culinary",
        "tourism_village",
        "craft",
    ];
    pub const SAMPLE: &str = include_str!("../fixtures/jelajahlokal_feed_destinations.json");

    #[derive(Clone, Debug, PartialEq, Serialize)]
    pub struct Destination {
        pub id: String,
        pub name: String,
        pub category: String,
        pub lat: f64,
        pub lon: f64,
        pub updated_at: Option<DateTime<Utc>>,
    }

    pub fn parse(v: &Value) -> Result<Vec<Destination>, String> {
        let list = data_items(v).ok_or("tourism: expected a data array")?;
        Ok(list
            .iter()
            .take(MAX_ITEMS)
            .filter_map(|o| {
                let (lat, lon) = lat_lon(o)?;
                Some(Destination {
                    id: text(o.get("id"), 64)?,
                    name: text(first(o, &["/name", "/title"]), 120)?,
                    category: text(o.get("category"), 40)
                        .unwrap_or_else(|| "other".into())
                        .to_lowercase(),
                    lat,
                    lon,
                    updated_at: time(o, &["/updated_at"]),
                })
            })
            .collect())
    }

    const PLACES: [(&str, &str, &str, f64, f64); 12] = [
        (
            "1",
            "Kampung Adat Cireundeu",
            "culture_history",
            -6.9497,
            107.5375,
        ),
        ("3", "Curug Cimahi", "nature", -6.8110, 107.5560),
        ("4", "Gedung Sate", "culture_history", -6.9025, 107.6188),
        (
            "5",
            "Museum Konferensi Asia Afrika",
            "culture_history",
            -6.9211,
            107.6098,
        ),
        (
            "6",
            "Alun-Alun Bandung dan Masjid Raya",
            "culture_history",
            -6.9218,
            107.6071,
        ),
        ("7", "Jalan Braga", "local_culinary", -6.9175, 107.6091),
        (
            "8",
            "Museum Geologi Bandung",
            "culture_history",
            -6.9005,
            107.6215,
        ),
        (
            "9",
            "Taman Vanda dan Taman Balai Kota",
            "nature",
            -6.9094,
            107.6091,
        ),
        ("10", "Saung Angklung Udjo", "craft", -6.8975, 107.6556),
        (
            "11",
            "Kampung Kreatif Dago Pojok",
            "tourism_village",
            -6.8775,
            107.6230,
        ),
        ("12", "Sentra Kaos Suci", "craft", -6.8990, 107.6370),
        (
            "13",
            "Kampung Wisata Cibunut",
            "tourism_village",
            -6.9135,
            107.6155,
        ),
    ];

    pub fn mock_feed(now: DateTime<Utc>, limit: usize, offset: usize) -> Value {
        let window = now.timestamp().div_euclid(30);
        let rotatable: Vec<usize> = (0..PLACES.len())
            .filter(|&i| PLACES.iter().filter(|p| p.2 == PLACES[i].2).count() > 1)
            .collect();
        let pos = window.rem_euclid(rotatable.len() as i64) as usize;
        let hidden = rotatable[pos];
        let back = rotatable[(pos + rotatable.len() - 1) % rotatable.len()];
        let day = now
            .date_naive()
            .and_hms_opt(0, 0, 0)
            .expect("midnight")
            .and_utc();
        let window_start = DateTime::from_timestamp(window * 30, 0).unwrap_or(now);
        let rows: Vec<Value> = PLACES
            .iter()
            .enumerate()
            .filter(|(i, _)| *i != hidden)
            .map(|(i, (id, name, cat, lat, lon))| {
                let updated = if i == back { window_start } else { day };
                json!({"id": id, "name": name, "category": cat,
                       "lat": lat, "lon": lon, "updated_at": iso(updated)})
            })
            .collect();
        json!({"data": page_of(&rows, limit, offset), "meta": mock_meta(now, window, rows.len())})
    }
}

pub mod health {
    use super::*;

    pub const SERVICE: &str = "health";
    pub const PATH: &str = "/donation-events";
    pub const SAMPLE: &str = include_str!("../fixtures/donorkita_donation_events.json");

    #[derive(Clone, Debug, PartialEq, Serialize)]
    pub struct DonationEvent {
        pub id: String,
        pub name: String,
        pub organizer: Option<String>,
        pub facility_id: Option<String>,
        pub address: Option<String>,
        pub lat: f64,
        pub lon: f64,
        pub opens_at: Option<DateTime<Utc>>,
        pub closes_at: Option<DateTime<Utc>>,
        pub slots_total: Option<u32>,
        pub slots_free: Option<u32>,
        pub capacity_per_hour: Option<u32>,
        pub status: Option<String>,
        pub needed_blood_types: Vec<String>,
        pub updated_at: Option<DateTime<Utc>>,
    }

    pub fn parse(v: &Value) -> Result<Vec<DonationEvent>, String> {
        let list = data_items(v).ok_or("health: expected a data array")?;
        Ok(list
            .iter()
            .take(MAX_ITEMS)
            .filter_map(|o| {
                let (lat, lon) = lat_lon(o)?;
                let slots_free = count(o, &["/slots_free", "/slots_available", "/available_slots"])
                    .or_else(|| {
                        let q = o.get("quota")?.as_u64()?;
                        let r = o.get("registered").and_then(Value::as_u64).unwrap_or(0);
                        Some(q.saturating_sub(r).min(1_000_000) as u32)
                    });
                let needed = o
                    .get("needed_blood_types")
                    .and_then(Value::as_array)
                    .map(|a| {
                        a.iter()
                            .take(16)
                            .filter_map(|t| text(Some(t), 16))
                            .map(|t| t.to_lowercase())
                            .collect()
                    })
                    .unwrap_or_default();
                Some(DonationEvent {
                    id: text(o.get("id"), 64)?,
                    name: text(first(o, &["/name", "/title", "/location/name"]), 120)?,
                    organizer: text(o.get("organizer"), 120),
                    facility_id: text(o.get("facility_id"), 64),
                    address: text(o.get("address"), 200),
                    lat,
                    lon,
                    opens_at: time(o, &["/opens_at", "/starts_at", "/start_time"]),
                    closes_at: time(o, &["/closes_at", "/ends_at", "/end_time"]),
                    slots_total: count(o, &["/slots_total", "/quota"]),
                    slots_free,
                    capacity_per_hour: count(o, &["/capacity_per_hour"]),
                    status: text(o.get("status"), 20).map(|s| s.to_lowercase()),
                    needed_blood_types: needed,
                    updated_at: time(o, &["/updated_at"]),
                })
            })
            .collect())
    }

    type Site = (
        &'static str,
        &'static str,
        Option<u32>,
        &'static str,
        f64,
        f64,
        i64,
        u32,
    );
    const SITES: [Site; 6] = [
        (
            "Donor Darah UDD PMI Kota Bandung",
            "UDD PMI Kota Bandung",
            Some(1),
            "Jl. Aceh No. 79, Bandung",
            -6.9097,
            107.6175,
            5,
            10,
        ),
        (
            "Donor Darah RSUP Dr. Hasan Sadikin",
            "RSUP Dr. Hasan Sadikin",
            Some(2),
            "Jl. Pasteur No. 38, Bandung",
            -6.8945,
            107.5985,
            4,
            8,
        ),
        (
            "Donor Darah Kampus Ganesha",
            "Unit Donor Kampus",
            Some(1),
            "Jl. Ganesha No. 10, Bandung",
            -6.8915,
            107.6107,
            5,
            10,
        ),
        (
            "Mobil Unit Alun-Alun Bandung",
            "UDD PMI Kota Bandung",
            Some(1),
            "Alun-Alun Bandung",
            -6.9218,
            107.6071,
            3,
            4,
        ),
        (
            "Donor Darah RS Al Islam",
            "RS Al Islam Bandung",
            Some(4),
            "Jl. Soekarno-Hatta No. 644, Bandung",
            -6.9378,
            107.6667,
            4,
            8,
        ),
        (
            "Donor Darah Komunitas Cimahi",
            "Komunitas Donor Cimahi",
            None,
            "Alun-Alun Cimahi",
            -6.8722,
            107.5425,
            3,
            4,
        ),
    ];
    const GROUPS: [&str; 5] = [
        "o_positive",
        "o_negative",
        "a_negative",
        "b_negative",
        "ab_negative",
    ];

    pub fn mock_events(now: DateTime<Utc>, limit: usize, offset: usize) -> Value {
        let cur_hour_ts = now.timestamp().div_euclid(3600) * 3600;
        let anchor = DateTime::from_timestamp(cur_hour_ts, 0).unwrap_or(now);
        let minute = now.timestamp().div_euclid(60) as u64;
        let mut rows: Vec<(DateTime<Utc>, usize, Value)> = SITES
            .iter()
            .enumerate()
            .map(
                |(i, (name, organizer, fac, address, lat, lon, hours, cap))| {
                    let offset_hours = (i / 2) as i64;
                    let opens = anchor + Duration::hours(offset_hours);
                    let closes = opens + Duration::hours(*hours);
                    let total = *hours as u64 * *cap as u64;
                    let taken = ((minute % 10) * total / 10 + i as u64 * 3) % total;
                    let needed: Vec<&str> =
                        if *cap <= 4 && (minute / 5 + (i / 2) as u64).is_multiple_of(2) {
                            Vec::new()
                        } else {
                            GROUPS
                                .iter()
                                .enumerate()
                                .filter(|(k, _)| (minute / 5 + (i + k) as u64).is_multiple_of(3))
                                .map(|(_, g)| *g)
                                .collect()
                        };
                    let updated = DateTime::from_timestamp((minute * 60) as i64, 0).unwrap_or(now);
                    let v = json!({
                        "id": format!("evt_{}", i + 1),
                        "name": name,
                        "organizer": organizer,
                        "facility_id": fac.map(|f| format!("fac_{f}")),
                        "address": address,
                        "lat": lat,
                        "lon": lon,
                        "opens_at": iso(opens),
                        "closes_at": iso(closes),
                        "slots_total": total,
                        "slots_free": total - taken,
                        "capacity_per_hour": cap,
                        "status": "scheduled",
                        "needed_blood_types": needed,
                        "updated_at": iso(updated),
                    });
                    (opens, i, v)
                },
            )
            .collect();
        rows.sort_by(|a, b| a.0.cmp(&b.0).then(a.1.cmp(&b.1)));
        let rows: Vec<Value> = rows.into_iter().map(|r| r.2).collect();
        json!({"data": page_of(&rows, limit, offset), "meta": mock_meta(now, minute as i64, rows.len())})
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn t(s: &str) -> DateTime<Utc> {
        s.parse().unwrap()
    }

    const TOURISM_KEYS: [&str; 6] = ["id", "name", "category", "lat", "lon", "updated_at"];
    const HEALTH_KEYS: [&str; 15] = [
        "id",
        "name",
        "organizer",
        "facility_id",
        "address",
        "lat",
        "lon",
        "opens_at",
        "closes_at",
        "slots_total",
        "slots_free",
        "capacity_per_hour",
        "status",
        "needed_blood_types",
        "updated_at",
    ];
    const META_KEYS: [&str; 5] = ["seq", "updated_at", "source", "stale", "total"];

    fn keys(v: &Value) -> Vec<String> {
        let mut k: Vec<String> = v.as_object().unwrap().keys().cloned().collect();
        k.sort();
        k
    }

    fn sorted(k: &[&str]) -> Vec<String> {
        let mut k: Vec<String> = k.iter().map(|s| s.to_string()).collect();
        k.sort();
        k
    }

    #[test]
    fn mocks_have_the_real_keys() {
        let now = t("2026-11-28T03:00:00Z");
        let real_t: Value = serde_json::from_str(tourism::SAMPLE).unwrap();
        let mock_t = tourism::mock_feed(now, 50, 0);
        assert_eq!(keys(&real_t["data"][0]), sorted(&TOURISM_KEYS));
        assert_eq!(keys(&mock_t["data"][0]), sorted(&TOURISM_KEYS));
        assert_eq!(keys(&mock_t["meta"]), sorted(&META_KEYS));
        let real_h: Value = serde_json::from_str(health::SAMPLE).unwrap();
        let mock_h = health::mock_events(now, 50, 0);
        assert_eq!(keys(&real_h["data"][0]), sorted(&HEALTH_KEYS));
        assert_eq!(keys(&mock_h["data"][0]), sorted(&HEALTH_KEYS));
        assert_eq!(keys(&mock_h["meta"]), sorted(&META_KEYS));
        assert_eq!(keys(&real_t["meta"]), sorted(&META_KEYS));
    }

    #[test]
    fn real_tourism_sample_parses() {
        let v: Value = serde_json::from_str(tourism::SAMPLE).unwrap();
        let d = tourism::parse(&v).unwrap();
        assert_eq!(d.len(), 3);
        assert_eq!(d[0].id, "1");
        assert_eq!(d[0].name, "Kampung Adat Cireundeu");
        assert_eq!(d[0].category, "culture_history");
        assert_eq!(d[0].updated_at, Some(t("2026-11-27T02:15:00Z")));
    }

    #[test]
    fn real_health_sample_parses_slots_free() {
        let v: Value = serde_json::from_str(health::SAMPLE).unwrap();
        let e = health::parse(&v).unwrap();
        assert_eq!(e.len(), 2);
        assert_eq!(e[0].id, "evt_1");
        assert_eq!(e[0].slots_free, Some(47), "DonorKita sends slots_free");
        assert_eq!(e[0].slots_total, Some(50));
        assert_eq!(e[0].facility_id.as_deref(), Some("fac_1"));
        assert_eq!(e[0].opens_at, Some(t("2036-11-29T01:00:00Z")));
        assert_eq!(e[0].needed_blood_types, vec!["ab_negative", "o_negative"]);
        assert_eq!(e[1].slots_free, Some(32));
    }

    #[test]
    fn mock_tourism_uses_real_ids_and_categories() {
        let now = t("2026-11-28T03:00:00Z");
        let v = tourism::mock_feed(now, 50, 0);
        let d = tourism::parse(&v).unwrap();
        assert_eq!(d.len(), 11);
        assert_eq!(v["meta"]["total"], 11);
        assert!(d.iter().all(|x| x.id.parse::<u32>().is_ok()));
        assert!(
            d.iter()
                .all(|x| tourism::CATEGORIES.contains(&x.category.as_str()))
        );
        let later =
            tourism::parse(&tourism::mock_feed(now + Duration::seconds(30), 50, 0)).unwrap();
        assert_ne!(d, later, "a different destination is hidden every 30 s");
        for step in 0..12 {
            let win = tourism::parse(&tourism::mock_feed(
                now + Duration::seconds(step * 30),
                50,
                0,
            ))
            .unwrap();
            assert_eq!(win.len(), 11);
            for cat in tourism::CATEGORIES {
                assert!(
                    win.iter().any(|p| p.category == cat),
                    "category {cat} emptied at step {step}"
                );
            }
        }
        let combined: std::collections::HashMap<String, &tourism::Destination> = d
            .iter()
            .chain(later.iter())
            .map(|p| (p.id.clone(), p))
            .collect();
        assert!(!combined.contains_key("2"));
        for (id, name, cat, lat, lon) in [
            (
                "1",
                "Kampung Adat Cireundeu",
                "culture_history",
                -6.9497,
                107.5375,
            ),
            ("3", "Curug Cimahi", "nature", -6.8110, 107.5560),
            ("4", "Gedung Sate", "culture_history", -6.9025, 107.6188),
            (
                "5",
                "Museum Konferensi Asia Afrika",
                "culture_history",
                -6.9211,
                107.6098,
            ),
            (
                "6",
                "Alun-Alun Bandung dan Masjid Raya",
                "culture_history",
                -6.9218,
                107.6071,
            ),
            ("7", "Jalan Braga", "local_culinary", -6.9175, 107.6091),
            (
                "8",
                "Museum Geologi Bandung",
                "culture_history",
                -6.9005,
                107.6215,
            ),
            (
                "9",
                "Taman Vanda dan Taman Balai Kota",
                "nature",
                -6.9094,
                107.6091,
            ),
        ] {
            let p = combined
                .get(id)
                .unwrap_or_else(|| panic!("missing live id {id}"));
            assert_eq!(p.name, name);
            assert_eq!(p.category, cat);
            assert!((p.lat - lat).abs() < 1e-6);
            assert!((p.lon - lon).abs() < 1e-6);
        }
    }

    #[test]
    fn mock_health_is_scheduled_open_and_changing() {
        let now = t("2026-11-28T03:00:00Z");
        let e = health::parse(&health::mock_events(now, 50, 0)).unwrap();
        assert_eq!(e.len(), 6);
        assert!(e.iter().all(|x| x.closes_at.unwrap() >= now));
        assert!(e.iter().all(|x| x.status.as_deref() == Some("scheduled")));
        assert!(e.windows(2).all(|w| w[0].opens_at <= w[1].opens_at));
        assert!(
            e.iter()
                .all(|x| x.slots_free.unwrap() <= x.slots_total.unwrap())
        );
        let expected_hours = [5, 4, 5, 3, 4, 3];
        for (i, ev) in e.iter().enumerate() {
            let opens = ev.opens_at.unwrap();
            let closes = ev.closes_at.unwrap();
            assert_eq!(opens, now + Duration::hours((i / 2) as i64));
            assert_eq!(closes - opens, Duration::hours(expected_hours[i]));
        }
        assert!(e[0].opens_at.unwrap() <= now && now < e[0].closes_at.unwrap());
        assert!(e[2].opens_at.unwrap() > now);
        assert_eq!(e[5].facility_id, None);
        assert!(
            e.iter()
                .any(|x| x.capacity_per_hour == Some(4) && x.slots_total == Some(12))
        );
        assert!(
            e.iter()
                .any(|x| x.capacity_per_hour == Some(10) && x.slots_total == Some(50))
        );
        let at_5m = health::parse(&health::mock_events(now + Duration::minutes(5), 50, 0)).unwrap();
        let blood = |v: &[health::DonationEvent], id: &str| {
            v.iter()
                .find(|x| x.id == id)
                .unwrap()
                .needed_blood_types
                .is_empty()
        };
        assert_ne!(blood(&e, "evt_4"), blood(&e, "evt_6"));
        assert_ne!(blood(&e, "evt_4"), blood(&at_5m, "evt_4"));
        assert_ne!(blood(&e, "evt_6"), blood(&at_5m, "evt_6"));
        let later = health::parse(&health::mock_events(now + Duration::minutes(3), 50, 0)).unwrap();
        let by_id = |v: &[health::DonationEvent], id: &str| {
            v.iter().find(|x| x.id == id).unwrap().slots_free
        };
        assert_ne!(by_id(&e, "evt_1"), by_id(&later, "evt_1"));
        let night = t("2026-11-28T14:34:00Z");
        let night_events = health::parse(&health::mock_events(night, 50, 0)).unwrap();
        assert_eq!(night_events.len(), 6);
        assert_eq!(night_events[0].opens_at, Some(t("2026-11-28T14:00:00Z")));
        assert_eq!(night_events[3].opens_at, Some(t("2026-11-28T15:00:00Z")));
        assert_eq!(night_events[3].closes_at, Some(t("2026-11-28T18:00:00Z")));
    }

    #[test]
    fn mocks_honour_limit_and_offset() {
        let now = t("2026-11-28T03:00:00Z");
        let v = tourism::mock_feed(now, 5, 10);
        assert_eq!(v["data"].as_array().unwrap().len(), 1);
        assert_eq!(v["meta"]["total"], 11);
        let v = health::mock_events(now, 2, 0);
        assert_eq!(v["data"].as_array().unwrap().len(), 2);
        assert_eq!(v["meta"]["total"], 6);
    }

    #[test]
    fn paginator_follows_meta_total() {
        let next = std::cell::Cell::new(0usize);
        let page = |n: usize, total: usize| {
            let start = next.replace(next.get() + n);
            let rows: Vec<Value> = (start..start + n).map(|i| json!({"id": i})).collect();
            json!({"data": rows, "meta": {"total": total, "seq": 1}})
        };
        let mut p = Paginator::new();
        assert_eq!(p.next_offset(), Some(0));
        p.push(page(200, 450)).unwrap();
        assert_eq!(p.next_offset(), Some(200));
        p.push(page(200, 450)).unwrap();
        assert_eq!(p.next_offset(), Some(400));
        p.push(page(50, 450)).unwrap();
        assert_eq!(p.next_offset(), None);
        let all = p.finish();
        assert_eq!(all["data"].as_array().unwrap().len(), 450);
        assert_eq!(all["meta"]["total"], 450);

        let mut p = Paginator::new();
        for _ in 0..MAX_PAGES {
            p.push(page(200, 100_000)).unwrap();
        }
        assert_eq!(p.next_offset(), None, "stops after MAX_PAGES");
        assert!(Paginator::new().push(json!({"error": "x"})).is_err());
    }

    #[test]
    fn paginator_drops_repeated_ids_but_keeps_paging_by_received_count() {
        let rows = |from: usize, to: usize| -> Vec<Value> {
            (from..to).map(|i| json!({"id": i.to_string()})).collect()
        };
        let mut p = Paginator::new();
        p.push(json!({"data": rows(0, 200), "meta": {"total": 300}}))
            .unwrap();
        assert_eq!(p.next_offset(), Some(200));
        p.push(json!({"data": rows(150, 250), "meta": {"total": 300}}))
            .unwrap();
        assert_eq!(p.next_offset(), None);
        let all = p.finish();
        assert_eq!(all["data"].as_array().unwrap().len(), 250);
    }

    #[test]
    fn untrusted_fields_are_cleaned() {
        let v = json!({"data": [
            {"id": 7, "name": "Curug\u{0007} Dago", "category": "Nature", "lat": "-6.87", "lon": 107.62, "extra": "ignored"},
            {"id": "y", "lat": -6.9, "lon": 107.6},
            {"id": "z", "name": "Bad", "lat": 91.0, "lon": 107.6},
        ]});
        let got = tourism::parse(&v).unwrap();
        assert_eq!(
            got.len(),
            1,
            "nameless and out-of-range entries are dropped"
        );
        assert_eq!(got[0].name, "Curug Dago");
        assert_eq!(got[0].id, "7");
        assert_eq!(got[0].category, "nature");
        assert!(tourism::parse(&json!({"error": "nope"})).is_err());
        let h = health::parse(&json!({"data": [
            {"id": "evt_9", "name": "Old shape", "location": {"lat": -6.9, "lng": 107.6}, "quota": 10, "registered": 4}
        ]}))
        .unwrap();
        assert_eq!(h[0].slots_free, Some(6));
        let v = json!({"data": [{"id": "1", "name": "Gedung\u{200B} Sate\u{202E}\u{2066}\u{200F}", "lat": -6.9, "lon": 107.6}]});
        assert_eq!(tourism::parse(&v).unwrap()[0].name, "Gedung Sate");
    }
}
