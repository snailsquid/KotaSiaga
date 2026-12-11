//! Lightweight in-memory ring buffer of sanitized incoming & outgoing HTTP calls
//! for the `/_mock/requests` live traffic inspector (MOCK_MODE only).

use std::collections::VecDeque;
use std::sync::Mutex;

use chrono::{SecondsFormat, Utc};
use serde::Serialize;

pub const CAPACITY: usize = 200;

#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
pub struct RequestEntry {
    pub id: u64,
    pub at: String,
    pub direction: &'static str,
    pub service: &'static str,
    pub peer: String,
    pub method: String,
    pub path: String,
    pub status: String,
    pub ms: u64,
    pub mode: String,
    pub attempt: u8,
}

#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
pub struct RequestsPage {
    pub items: Vec<RequestEntry>,
    pub latest_id: u64,
}

struct Inner {
    next_id: u64,
    entries: VecDeque<RequestEntry>,
}

pub struct RequestLog {
    enabled: bool,
    capacity: usize,
    inner: Mutex<Inner>,
}

impl RequestLog {
    pub fn new(enabled: bool) -> Self {
        Self::with_capacity(enabled, CAPACITY)
    }

    pub fn with_capacity(enabled: bool, capacity: usize) -> Self {
        Self {
            enabled,
            capacity: capacity.max(1),
            inner: Mutex::new(Inner {
                next_id: 0,
                entries: VecDeque::with_capacity(if enabled { capacity.min(CAPACITY) } else { 0 }),
            }),
        }
    }

    #[allow(clippy::too_many_arguments)]
    pub fn record(
        &self,
        direction: &'static str,
        peer: &str,
        method: &str,
        path: &str,
        status: &str,
        ms: u64,
        mode: &str,
        attempt: u8,
    ) {
        if !self.enabled {
            return;
        }
        let clean_path = sanitize_path(path);
        let clean_peer = sanitize_peer(peer);
        let at = Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true);
        let mut inner = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        inner.next_id += 1;
        let id = inner.next_id;
        if inner.entries.len() >= self.capacity {
            inner.entries.pop_front();
        }
        inner.entries.push_back(RequestEntry {
            id,
            at,
            direction,
            service: "core",
            peer: clean_peer,
            method: method.to_string(),
            path: clean_path,
            status: status.to_string(),
            ms,
            mode: mode.to_string(),
            attempt: attempt.max(1),
        });
    }

    pub fn list(&self, since_id: u64, limit: usize) -> RequestsPage {
        let limit = limit.clamp(1, CAPACITY);
        let inner = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        let latest_all = inner.next_id;
        if since_id == 0 {
            let total = inner.entries.len();
            let skip = total.saturating_sub(limit);
            let items: Vec<RequestEntry> = inner.entries.iter().skip(skip).cloned().collect();
            return RequestsPage {
                items,
                latest_id: latest_all,
            };
        }
        let items: Vec<RequestEntry> = inner
            .entries
            .iter()
            .filter(|e| e.id > since_id)
            .take(limit)
            .cloned()
            .collect();
        let latest_id = items.last().map(|e| e.id).unwrap_or(latest_all);
        RequestsPage { items, latest_id }
    }
}

/// Strips any query string or fragment so secrets in URL parameters are never captured.
pub fn sanitize_path(raw: &str) -> String {
    let base = raw.split(['?', '#']).next().unwrap_or("/").trim();
    if base.is_empty() {
        "/".to_string()
    } else {
        base.chars().filter(|c| !c.is_control()).take(256).collect()
    }
}

fn sanitize_peer(raw: &str) -> String {
    let cleaned: String = raw
        .trim()
        .chars()
        .filter(|c| !c.is_control() && !c.is_whitespace())
        .take(64)
        .collect();
    if cleaned.is_empty() {
        "anon".to_string()
    } else {
        cleaned
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn evicts_oldest_and_filters_by_since_id_and_limit() {
        let log = RequestLog::with_capacity(true, 4);
        for i in 1..=6 {
            log.record(
                "in",
                "tourism",
                "GET",
                &format!("/api/risk?token=secret_{i}"),
                "200",
                i,
                "mock",
                1,
            );
        }
        // Capacity 4 -> holds ids 3, 4, 5, 6.
        let all = log.list(0, 100);
        assert_eq!(all.latest_id, 6);
        assert_eq!(
            all.items.iter().map(|e| e.id).collect::<Vec<_>>(),
            vec![3, 4, 5, 6]
        );
        assert!(all.items.iter().all(|e| e.path == "/api/risk"));

        let tail = log.list(0, 2);
        assert_eq!(
            tail.items.iter().map(|e| e.id).collect::<Vec<_>>(),
            vec![5, 6]
        );
        assert_eq!(tail.latest_id, 6);

        let page1 = log.list(3, 2);
        assert_eq!(
            page1.items.iter().map(|e| e.id).collect::<Vec<_>>(),
            vec![4, 5]
        );
        assert_eq!(page1.latest_id, 5);

        let page2 = log.list(5, 2);
        assert_eq!(
            page2.items.iter().map(|e| e.id).collect::<Vec<_>>(),
            vec![6]
        );
        assert_eq!(page2.latest_id, 6);

        let empty = log.list(6, 2);
        assert!(empty.items.is_empty());
        assert_eq!(empty.latest_id, 6);
    }

    #[test]
    fn disabled_log_records_nothing() {
        let log = RequestLog::new(false);
        log.record("in", "admin", "GET", "/api/health", "200", 1, "live", 1);
        let page = log.list(0, 100);
        assert!(page.items.is_empty());
        assert_eq!(page.latest_id, 0);
    }
}
