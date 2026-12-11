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
            service: "integration",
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
