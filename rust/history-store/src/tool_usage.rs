use crate::{Access, Result, Store, StoreError};
use chrono::{DateTime, SecondsFormat};
use regex::Regex;
use rusqlite::{params, OptionalExtension, TransactionBehavior};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    path::Path,
    sync::LazyLock,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

pub fn event_millis(value: &str) -> Option<i64> {
    (value.len() <= 40).then_some(())?;
    Some(crate::timestamp::parse_offset_stamp(value, true)?.timestamp_millis())
}

pub const WEEK: i64 = 604800000;
pub fn now() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}
pub fn iso(ms: i64) -> Result<String> {
    Ok(DateTime::from_timestamp_millis(ms)
        .ok_or(StoreError::InvalidQuery)?
        .to_rfc3339_opts(SecondsFormat::Millis, true))
}
pub fn digest(parts: &[&str]) -> String {
    let mut h = Sha256::new();
    for (index, part) in parts.iter().enumerate() {
        if index != 0 {
            h.update([0]);
        }
        h.update(part.as_bytes());
    }
    format!("{:x}", h.finalize())
}
pub fn name(s: &str) -> bool {
    (1..=256).contains(&s.len())
        && s.bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"_.-".contains(&c))
}
pub fn plugin(s: &str) -> bool {
    s.split_once('@')
        .is_some_and(|(a, b)| name(a) && name(b) && a.len() <= 100 && b.len() <= 100)
}
pub fn version(s: &str) -> bool {
    static RE: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"^[0-9]+(?:\.[0-9]+)*(?:[-+][A-Za-z0-9_.-]+)?$").unwrap());
    RE.is_match(s)
}
fn nullable<'de, D: Deserializer<'de>>(d: D) -> std::result::Result<Option<String>, D::Error> {
    Option::deserialize(d)
}
#[derive(Clone, Debug, PartialEq, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Event {
    pub time: i64,
    pub tool: String,
    #[serde(deserialize_with = "nullable")]
    pub plugin: Option<String>,
    #[serde(deserialize_with = "nullable")]
    pub version: Option<String>,
    pub id: String,
    pub outcome: String,
}
impl Event {
    pub fn valid(&self) -> bool {
        (1..253402300799000).contains(&self.time)
            && name(&self.tool)
            && self.id.len() == 64
            && self
                .id
                .bytes()
                .all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c))
            && matches!(self.outcome.as_str(), "failure" | "success" | "unknown")
            && self.plugin.as_deref().is_none_or(plugin)
            && self
                .version
                .as_deref()
                .is_none_or(|v| self.plugin.is_some() && version(v))
    }
}
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Evidence {
    Confirmed,
    Reference,
    SkillRead,
    Activation,
    SkillReference,
}
impl Evidence {
    fn key(self) -> &'static str {
        match self {
            Self::Confirmed => "confirmed",
            Self::Reference => "reference",
            Self::SkillRead => "skill_read",
            Self::Activation => "activation",
            Self::SkillReference => "skill_reference",
        }
    }
}
#[derive(Clone, Copy)]
pub enum Source {
    Hook,
    Session,
    NativeSkill,
}
impl Source {
    fn key(self) -> &'static str {
        match self {
            Self::Hook => "hook",
            Self::Session => "session",
            Self::NativeSkill => "native_skill",
        }
    }
}
fn writer(dir: &Path) -> Result<Store> {
    let deadline = Instant::now() + Duration::from_secs(3);
    loop {
        match Store::open(dir, Access::ReadWrite) {
            Err(StoreError::Sql(rusqlite::Error::SqliteFailure(e, _)))
                if matches!(
                    e.code,
                    rusqlite::ErrorCode::DatabaseBusy | rusqlite::ErrorCode::DatabaseLocked
                ) && Instant::now() < deadline =>
            {
                std::thread::sleep(Duration::from_millis(10))
            }
            result => {
                let store = result?.ok_or(StoreError::InvalidQuery)?;
                store.db.busy_timeout(Duration::from_secs(3))?;
                return Ok(store);
            }
        }
    }
}
fn state(db: &rusqlite::Connection, key: &str) -> Result<Value> {
    let raw: Option<String> = db
        .query_row(
            "SELECT metadata FROM history_state WHERE namespace=?",
            [key],
            |r| r.get(0),
        )
        .optional()?;
    raw.map_or(Ok(Value::Null), |s| {
        serde_json::from_str(&s).map_err(|_| StoreError::InvalidQuery)
    })
}
fn save_state(db: &rusqlite::Connection, key: &str, value: &Value) -> Result<()> {
    db.execute(
        "INSERT OR REPLACE INTO history_state(namespace,metadata,updated_at) VALUES(?,?,?)",
        params![key, value.to_string(), now() * 1000000],
    )?;
    Ok(())
}
pub fn backfill_status(dir: &Path, report: &Value) -> Result<()> {
    save_state(&writer(dir)?.db, "tool_usage_backfill", report)
}
pub fn write(
    dir: &Path,
    events: &[(Evidence, Event)],
    source: Source,
    observed: Option<i64>,
    run: Option<&str>,
) -> Result<()> {
    if events.is_empty() && observed.is_none() {
        return Ok(());
    }
    if !events.iter().all(|(_, e)| e.valid()) {
        return Err(StoreError::InvalidQuery);
    }
    let mut store = writer(dir)?;
    let tx = store
        .db
        .transaction_with_behavior(TransactionBehavior::Immediate)?;
    let days = crate::legacy::retention(&tx)?;
    let boundary = if days > 0 {
        now().saturating_sub(days.saturating_mul(86400000)).max(0)
    } else {
        0
    };
    let run = run.map(|s| digest(&[s]));
    let mut latest = observed.unwrap_or(0);
    for (section, event) in events {
        latest = latest.max(event.time);
        if event.time < boundary {
            continue;
        }
        let old: Option<String> = tx.query_row(
            "SELECT payload FROM history_items WHERE namespace='tool_usage' AND section=? AND item_key=?",
            params![section.key(), event.id], |row| row.get(0),
        ).optional()?;
        let mut e = event.clone();
        if let Some(raw) = old {
            let prev: Event = serde_json::from_str(&raw).map_err(|_| StoreError::InvalidQuery)?;
            if !prev.valid() {
                return Err(StoreError::InvalidQuery);
            }
            if prev.tool != e.tool {
                continue;
            }
            e.time = e.time.min(prev.time);
            if prev.plugin.is_some() && prev.plugin != e.plugin {
                e.version = None
            }
            e.plugin = prev.plugin.or(e.plugin);
            e.version = prev.version.or(e.version);
            if prev.outcome != "unknown" {
                e.outcome = prev.outcome
            }
        }
        let stamp = iso(e.time)?;
        if let (Evidence::Confirmed, Some(run)) = (section, &run) {
            tx.execute(
                "INSERT OR IGNORE INTO history_items(namespace,section,item_key,ordinal,event_time,payload)
                 VALUES('tool_usage','run_member',?,0,?,?)",
                params![e.id, iso(event.time)?, json!({"run":run}).to_string()],
            )?;
        }
        tx.execute(
            "INSERT INTO history_items(namespace,section,item_key,ordinal,event_time,payload)
             VALUES('tool_usage',?,?,0,?,?)
             ON CONFLICT(namespace,section,item_key) DO UPDATE SET payload=excluded.payload,event_time=excluded.event_time
             WHERE payload!=excluded.payload",
            params![section.key(), e.id, stamp, serde_json::to_string(&e).map_err(|_| StoreError::InvalidQuery)?],
        )?;
    }
    let mut health = state(&tx, "tool_usage")?;
    if !health.is_null() && !health.is_object() {
        return Err(StoreError::InvalidQuery);
    }
    let key = source.key();
    health[key] = json!(health[key].as_i64().unwrap_or(0).max(latest));
    save_state(&tx, "tool_usage", &health)?;
    if boundary > 0 {
        tx.execute(
            "DELETE FROM history_items WHERE rowid IN (
                 SELECT rowid FROM history_items WHERE namespace='tool_usage' AND event_time<? ORDER BY event_time LIMIT 500
             )", [iso(boundary)?],
        )?;
    }
    tx.commit()?;
    Ok(())
}
#[derive(Default)]
pub struct Window {
    pub health: Value,
    pub backfill: Value,
    pub counts: Vec<(String, String, Option<String>, String, i64)>,
    pub members: Vec<(String, String, i64)>,
}
pub fn window(dir: &Path, start: i64, end: i64) -> Result<Window> {
    let opened = match Store::open(dir, Access::ReadOnly) {
        Err(StoreError::UnsupportedSchema {
            application,
            version,
        }) if crate::migration::legacy((application, version)) => {
            Store::upgrade(dir)?;
            Store::open(dir, Access::ReadOnly)?
        }
        other => other?,
    };
    let Some(mut store) = opened else {
        return Ok(Window::default());
    };
    let tx = store.db.transaction()?;
    let start = iso(start)?;
    let end = iso(end)?;
    let counts = tx.prepare(
        "SELECT section,json_extract(payload,'$.tool'),json_extract(payload,'$.plugin'),json_extract(payload,'$.outcome'),count(*)
         FROM history_items WHERE namespace='tool_usage'
         AND section IN ('confirmed','reference','activation','skill_read','skill_reference')
         AND event_time BETWEEN ? AND ? GROUP BY 1,2,3,4",
    )?.query_map(params![start,end], |r| Ok((r.get(0)?,r.get(1)?,r.get(2)?,r.get(3)?,r.get(4)?)))?
        .collect::<rusqlite::Result<_>>()?;
    let members = tx.prepare(
        "SELECT json_extract(m.payload,'$.run'),json_extract(c.payload,'$.tool'),count(*)
         FROM history_items m JOIN history_items c ON c.namespace=m.namespace AND c.item_key=m.item_key
         WHERE m.namespace='tool_usage' AND m.section='run_member' AND c.section='confirmed'
         AND c.event_time BETWEEN ? AND ? GROUP BY 1,2",
    )?.query_map(params![start,end], |r| Ok((r.get(0)?,r.get(1)?,r.get(2)?)))?
        .collect::<rusqlite::Result<_>>()?;
    Ok(Window {
        counts,
        members,
        health: state(&tx, "tool_usage")?,
        backfill: state(&tx, "tool_usage_backfill")?,
    })
}
