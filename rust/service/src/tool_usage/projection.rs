//! Content-free projections of native Codex events and literal references.
use lam_history_store::tool_usage::{
    digest, event_millis, iso, name as valid_name, plugin as valid_plugin,
    version as valid_version, WEEK,
};
use lam_history_store::tool_usage::{Event, Evidence, Source};
use lam_session_core::{
    nested_invocations_with_limit, skill_reference_paths, CommandMetadata, LINE_LIMIT,
};
use serde_json::{json, Map, Value};
use std::collections::{HashMap, HashSet};
use std::error::Error;
use std::fs;
use std::io::{self, BufRead, BufReader, Read};
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

const TIME_LIMIT: i64 = 253_402_300_799_000;
const BATCH: usize = 256;
const SKILL_LIMIT: usize = 40;
const BAD_BATCH: &str = "Invalid local log batch";

fn valid(predicate: fn(&str) -> bool, value: Option<&Value>) -> Option<&str> {
    value.and_then(Value::as_str).filter(|s| predicate(s))
}
fn millis(value: Option<&Value>) -> Option<i64> {
    event_millis(value?.as_str()?).filter(|stamp| (1..TIME_LIMIT).contains(stamp))
}

fn event(
    time: i64,
    tool: &str,
    owner: (Option<&str>, Option<&str>),
    id: String,
    outcome: &str,
) -> Event {
    Event {
        time,
        tool: tool.to_owned(),
        plugin: owner.0.map(str::to_owned),
        version: owner.1.map(str::to_owned),
        id,
        outcome: outcome.to_owned(),
    }
}

/// Components with the same normalization as a pure POSIX path.
fn posix_parts(path: &str) -> Vec<&str> {
    let slashes = path.len() - path.trim_start_matches('/').len();
    let root = match slashes {
        0 => None,
        2 => Some("//"),
        _ => Some("/"),
    };
    root.into_iter()
        .chain(
            path.split('/')
                .filter(|part| !part.is_empty() && *part != "."),
        )
        .collect()
}

fn skill_name<'a>(parts: &[&'a str]) -> Option<&'a str> {
    match parts {
        [.., name, "SKILL.md"] if valid_name(name) => Some(name),
        _ => None,
    }
}

fn skill_owner<'a>(parts: &[&'a str], home: &Path) -> (Option<String>, Option<&'a str>) {
    let mut cache = home.join("plugins/cache").to_string_lossy().into_owned();
    if cfg!(windows) {
        cache = cache.replace('\\', "/");
        if let Some(plain) = cache.strip_prefix("//?/UNC/") {
            cache = format!("//{plain}");
        } else if let Some(plain) = cache.strip_prefix("//?/") {
            cache = plain.to_owned();
        }
    }
    let root = posix_parts(&cache);
    let count = parts.len();
    if count != root.len() + 6 || !parts.starts_with(&root) || parts[count - 3] != "skills" {
        return (None, None);
    }
    let owner = format!("{}@{}", parts[count - 5], parts[count - 6]);
    if !valid_plugin(&owner) {
        return (None, None);
    }
    let revision = Some(parts[count - 4]).filter(|value| valid_version(value));
    (Some(owner), revision)
}

fn qualified_tool(payload: &Map<String, Value>) -> String {
    let tool = payload.get("name").and_then(Value::as_str).unwrap_or("");
    match valid(
        |s| s.len() <= 100 && valid_name(s),
        payload.get("namespace"),
    ) {
        Some(space)
            if !tool.starts_with("mcp__")
                && !tool.starts_with(&format!("{space}."))
                && !tool.starts_with(&format!("{space}__")) =>
        {
            let separator = if space.starts_with("mcp__") {
                "__"
            } else {
                "."
            };
            format!("{space}{separator}{tool}")
        }
        _ => tool.to_owned(),
    }
}

/// A recorded request yields references only, never a confirmed call.
fn references(
    payload: &Map<String, Value>,
    session: &str,
    home: &Path,
    time: i64,
) -> Vec<(Evidence, Event)> {
    let mut events = Vec::new();
    let Some(identity) = valid(valid_name, payload.get("call_id")) else {
        return events;
    };
    let tool = qualified_tool(payload);
    let raw = payload.get("arguments").or_else(|| payload.get("input"));
    let source = raw
        .and_then(Value::as_str)
        .filter(|_| matches!(tool.as_str(), "exec" | "functions.exec"));
    let calls: Vec<(String, Option<Value>)> = match source {
        Some(source) => nested_invocations_with_limit(source, LINE_LIMIT)
            .calls
            .into_iter()
            .map(|call| (call.tool.to_owned(), call.literal))
            .collect(),
        None => {
            let args = match raw {
                Some(Value::String(text)) => serde_json::from_str(text).ok(),
                other => other.cloned(),
            };
            vec![(tool, args)]
        }
    };
    if source.is_some() {
        for (index, (tool, _)) in calls.iter().enumerate() {
            if valid_name(tool) {
                let id = digest(&[session, identity, "reference", &index.to_string()]);
                events.push((
                    Evidence::Reference,
                    event(time, tool, (None, None), id, "unknown"),
                ));
            }
        }
    }
    let skills = calls
        .iter()
        .flat_map(|(tool, args)| {
            skill_reference_paths(tool, args.as_ref().and_then(Value::as_object))
        })
        .take(SKILL_LIMIT);
    for (index, skill) in skills.enumerate() {
        let path = skill.path.replace('\\', "/");
        let parts = posix_parts(&path);
        if let Some(name) = skill_name(&parts) {
            let (owner, revision) = skill_owner(&parts, home);
            let id = digest(&[session, identity, "skill_reference", &index.to_string()]);
            events.push((
                Evidence::SkillReference,
                event(time, name, (owner.as_deref(), revision), id, "unknown"),
            ));
        }
    }
    let mut commands = CommandMetadata::default();
    for (tool, args) in &calls {
        commands.observe_selected(tool, args.as_ref().and_then(Value::as_object), false, true);
    }
    for (index, check) in commands.checks.iter().enumerate() {
        // Only canonical check IDs are retained, never the original command.
        let name = check
            .operation
            .split_whitespace()
            .collect::<Vec<_>>()
            .join(".");
        if valid_name(&name) {
            let id = digest(&[session, identity, "check", &index.to_string()]);
            events.push((
                Evidence::Reference,
                event(time, &name, (None, None), id, "unknown"),
            ));
        }
    }
    events
}

fn exit_outcome(code: Option<&Value>) -> &'static str {
    let Some(Value::Number(code)) = code else {
        return "unknown";
    };
    let code = code.to_string();
    if code.contains(['.', 'e', 'E']) {
        "unknown"
    } else if code == "0" || code == "-0" {
        "success"
    } else {
        "failure"
    }
}

/// Require one plain reader invocation. Conditional branches can appear in parsed_cmd.
fn plain_reader(item: &Map<String, Value>) -> Option<Vec<String>> {
    let raw = item.get("command")?.as_array()?.last()?.as_str()?;
    if raw.contains([';', '&', '|', '<', '>', '`', '$', '\n']) {
        return None;
    }
    let words = shlex::split(raw)?;
    let reader = matches!(
        words.first()?.as_str(),
        "cat" | "sed" | "more" | "Get-Content" | "type"
    );
    let informational = words[1..]
        .iter()
        .any(|word| word == "--help" || word == "--version");
    (reader && !informational).then_some(words)
}

/// Use native completion identities. A source expression only yields references.
pub fn project(record: &Value, session: &str, home: &Path) -> Vec<(Evidence, Event)> {
    let Some(payload) = record.get("payload").and_then(Value::as_object) else {
        return Vec::new();
    };
    let Some(time) = millis(record.get("timestamp")).filter(|_| !session.is_empty()) else {
        return Vec::new();
    };
    let record_type = record.get("type").and_then(Value::as_str);
    let kind = payload.get("type").and_then(Value::as_str);
    if record_type == Some("response_item")
        && matches!(kind, Some("custom_tool_call" | "function_call"))
    {
        return references(payload, session, home, time);
    }
    let mut events = Vec::new();
    let Some(item) = payload.get("item").and_then(Value::as_object) else {
        return events;
    };
    if record_type != Some("event_msg")
        || kind != Some("item_completed")
        || payload.get("thread_id").and_then(Value::as_str) != Some(session)
    {
        return events;
    }
    let Some(identity) = valid(valid_name, item.get("id")) else {
        return events;
    };
    let plugin = valid(valid_plugin, item.get("pluginId"));
    let version = plugin.and_then(|_| valid(valid_version, item.get("pluginVersion")));
    let (tool, outcome) = match item.get("type").and_then(Value::as_str) {
        Some("McpToolCall") => {
            let (Some(server), Some(tool), Some(result)) = (
                valid(valid_name, item.get("server")),
                valid(valid_name, item.get("tool")),
                item.get("result").and_then(Value::as_object),
            ) else {
                return events;
            };
            let tool = format!("mcp__{server}__{tool}");
            if !valid_name(&tool) {
                return events;
            }
            let outcome = match result.get("isError").and_then(Value::as_bool) {
                Some(true) => "failure",
                Some(false) => "success",
                None => match item.get("status").and_then(Value::as_str) {
                    Some("completed") => "success",
                    Some("failed") => "failure",
                    _ => "unknown",
                },
            };
            (tool, outcome)
        }
        Some("CommandExecution") => ("Bash".to_owned(), exit_outcome(item.get("exit_code"))),
        _ => return events,
    };
    events.push((
        Evidence::Confirmed,
        event(
            time,
            &tool,
            (plugin, version),
            digest(&[session, identity]),
            outcome,
        ),
    ));
    if tool != "Bash" || outcome != "success" {
        return events;
    }
    let Some(parsed) = item.get("parsed_cmd").and_then(Value::as_array) else {
        return events;
    };
    let Some(words) = plain_reader(item) else {
        return events;
    };
    let words: HashSet<&str> = words.iter().map(String::as_str).collect();
    for command in parsed {
        if command.get("type").and_then(Value::as_str) != Some("read") {
            continue;
        }
        let Some(original) = command.get("path").and_then(Value::as_str) else {
            continue;
        };
        if !words.contains(original) {
            continue;
        }
        let path = original.replace('\\', "/");
        let parts = posix_parts(&path);
        let Some(name) = skill_name(&parts) else {
            continue;
        };
        let (owner, revision) = skill_owner(&parts, home);
        let normalized = match parts.first() {
            Some(root @ (&"/" | &"//")) => format!("{root}{}", parts[1..].join("/")),
            _ => parts.join("/"),
        };
        events.push((
            Evidence::SkillRead,
            event(
                time,
                name,
                (owner.as_deref(), revision),
                digest(&[session, identity, "read", &normalized]),
                "unknown",
            ),
        ));
    }
    events
}

fn objects(value: Option<&Value>) -> Result<Vec<&Map<String, Value>>, &'static str> {
    value
        .and_then(Value::as_array)
        .and_then(|items| items.iter().map(Value::as_object).collect())
        .ok_or(BAD_BATCH)
}

fn activation(record: &Map<String, Value>) -> Result<Option<(Evidence, Event)>, &'static str> {
    let attributes = match record.get("attributes") {
        Some(value) => objects(Some(value))?,
        None => Vec::new(),
    };
    let attributes: HashMap<&str, Option<&Value>> = attributes
        .into_iter()
        .filter_map(|attribute| {
            let key = attribute.get("key")?.as_str()?;
            let value = attribute.get("value")?.as_object()?;
            Some((key, value.get("stringValue")))
        })
        .collect();
    let get = |key: &str| attributes.get(key).copied().flatten();
    if get("event.name").and_then(Value::as_str) != Some("codex.skill_invocation") {
        return Ok(None);
    }
    let (Some(session), Some(turn), Some(skill), Some(time)) = (
        valid(valid_name, get("conversation.id")),
        valid(valid_name, get("turn.id")),
        valid(valid_name, get("skill.name")),
        get("event.timestamp")
            .and_then(Value::as_str)
            .and_then(event_millis)
            .filter(|&t| t != 0),
    ) else {
        return Ok(None);
    };
    let Some(kind @ ("explicit" | "implicit")) =
        get("skill.invocation_type").and_then(Value::as_str)
    else {
        return Ok(None);
    };
    let Some(instant) = valid(
        |s| (1..=20).contains(&s.len()) && s.bytes().all(|b| b.is_ascii_digit()),
        record.get("observedTimeUnixNano"),
    )
    .filter(|value| value.bytes().any(|byte| byte != b'0')) else {
        return Ok(None);
    };
    if !(1..TIME_LIMIT).contains(&time) {
        return Err(BAD_BATCH);
    }
    let plugin = valid(valid_plugin, get("skill.plugin_id"));
    let id = digest(&[session, turn, skill, plugin.unwrap_or(""), kind, instant]);
    Ok(Some((
        Evidence::Activation,
        event(time, skill, (plugin, None), id, "unknown"),
    )))
}

/// Project only the native Codex log scope and event, discarding all other attributes.
pub fn native(batch: &Value) -> Result<Vec<(Evidence, Event)>, &'static str> {
    let mut events = Vec::new();
    for resource in objects(batch.get("resourceLogs"))? {
        for scope in objects(resource.get("scopeLogs"))? {
            let name = scope
                .get("scope")
                .and_then(|descriptor| descriptor.get("name"))
                .and_then(Value::as_str);
            if name != Some("codex_otel.log_only") {
                continue;
            }
            for record in objects(scope.get("logRecords"))? {
                events.extend(activation(record)?);
            }
        }
    }
    Ok(events)
}

/// Links are never followed, so every selected entry stays under the home directory.
fn real_directory(path: &Path) -> bool {
    fs::symlink_metadata(path)
        .is_ok_and(|metadata| metadata.is_dir() && !crate::sessions::redirected(&metadata))
}

fn entries(directory: &Path, skipped: &mut u64) -> Vec<fs::DirEntry> {
    let Ok(listing) = fs::read_dir(directory) else {
        *skipped += 1;
        return Vec::new();
    };
    let mut result = Vec::new();
    for entry in listing {
        match entry {
            Ok(entry) => result.push(entry),
            Err(_) => *skipped += 1,
        }
    }
    result.sort_by_key(fs::DirEntry::file_name);
    result
}

fn rollouts(directory: &Path, skipped: &mut u64) -> Vec<PathBuf> {
    entries(directory, skipped)
        .into_iter()
        .filter(|entry| {
            let name = entry.file_name();
            let name = name.to_string_lossy();
            name.starts_with("rollout-")
                && name.ends_with(".jsonl")
                && entry.file_type().is_ok_and(|kind| kind.is_file())
        })
        .map(|entry| entry.path())
        .collect()
}

fn session_files(home: &Path, root: &Path, skipped: &mut u64) -> Vec<PathBuf> {
    let mut directories = vec![root.to_path_buf()];
    for _ in 0..3 {
        directories = directories
            .iter()
            .flat_map(|directory| entries(directory, skipped))
            .filter(|entry| real_directory(&entry.path()))
            .map(|entry| entry.path())
            .collect();
    }
    let mut files: Vec<PathBuf> = directories
        .iter()
        .flat_map(|directory| rollouts(directory, skipped))
        .collect();
    let archived = home.join("archived_sessions");
    if real_directory(&archived) {
        files.extend(rollouts(&archived, skipped));
    }
    files
}

/// Drop the remainder of a rejected line without buffering it.
fn discard_line(reader: &mut impl BufRead) -> io::Result<()> {
    loop {
        let data = reader.fill_buf()?;
        if data.is_empty() {
            return Ok(());
        }
        let end = data.iter().position(|byte| *byte == b'\n');
        let width = end.map_or(data.len(), |index| index + 1);
        reader.consume(width);
        if end.is_some() {
            return Ok(());
        }
    }
}

struct Replay<'a> {
    home: &'a Path,
    directory: PathBuf,
    runs: HashMap<String, (String, String)>,
    start: i64,
    end: i64,
    files: u64,
    skipped: u64,
}

#[derive(Default)]
struct Pending {
    session: Option<String>,
    latest: Option<i64>,
    events: Vec<(Evidence, Event)>,
}

impl Replay<'_> {
    fn flush(&self, pending: &mut Pending) -> lam_history_store::Result<()> {
        if pending.events.is_empty() && pending.latest.is_none() {
            return Ok(());
        }
        let run = pending
            .session
            .as_deref()
            .filter(|session| self.runs.contains_key(*session));
        lam_history_store::tool_usage::write(
            &self.directory,
            &pending.events,
            Source::Session,
            pending.latest,
            run,
        )?;
        pending.events.clear();
        Ok(())
    }

    /// Read at most the length observed at open, so an active writer cannot extend the replay.
    fn file(&mut self, path: &Path) -> Result<(), Box<dyn Error + Send + Sync>> {
        let file = crate::sessions::open_source(self.home, path)?;
        let metadata = file.metadata()?;
        if !metadata.is_file() || crate::sessions::redirected(&metadata) {
            return Err(io::Error::other("Invalid session source").into());
        }
        let modified = metadata.modified()?.duration_since(UNIX_EPOCH);
        if modified.map_or(0, |age| age.as_millis() as i128) < i128::from(self.start) {
            return Ok(());
        }
        let mut reader = BufReader::new(file.take(metadata.len()));
        let mut pending = Pending::default();
        let mut counted = false;
        let mut line = Vec::new();
        loop {
            line.clear();
            let limit = LINE_LIMIT as u64 + 1;
            if (&mut reader).take(limit).read_until(b'\n', &mut line)? == 0 {
                break;
            }
            let terminated = line.ends_with(b"\n");
            if line.len() > LINE_LIMIT || !terminated {
                if !terminated {
                    discard_line(&mut reader)?;
                }
                self.skipped += 1;
                continue;
            }
            let Ok(record) = serde_json::from_slice::<Value>(
                line.strip_prefix(b"\xef\xbb\xbf").unwrap_or(&line),
            ) else {
                self.skipped += 1;
                continue;
            };
            let Some(payload) = record.get("payload").and_then(Value::as_object) else {
                continue;
            };
            if record.get("type").and_then(Value::as_str) == Some("session_meta") {
                let session = valid(valid_name, payload.get("id"));
                if session != pending.session.as_deref() {
                    // Run membership belongs to the session which issued the batch.
                    self.flush(&mut pending)?;
                    pending.session = session.map(str::to_owned);
                    pending.latest = None;
                }
            }
            let Some(time) = millis(record.get("timestamp"))
                .filter(|time| (self.start..=self.end).contains(time))
            else {
                continue;
            };
            let Some(session) = pending.session.as_deref() else {
                continue;
            };
            let events = project(&record, session, self.home);
            if !counted {
                self.files += 1;
                counted = true;
            }
            pending.latest = pending.latest.max(Some(time));
            pending.events.extend(events);
            if pending.events.len() >= BATCH {
                self.flush(&mut pending)?;
            }
        }
        self.flush(&mut pending)?;
        Ok(())
    }
}

/// Explicit seven-day backfill. Inspect only session metadata and tool record kinds.
pub fn replay(home: &Path, end: i64) -> Result<Value, Box<dyn Error + Send + Sync>> {
    if !(0..TIME_LIMIT).contains(&end) {
        return Err("Invalid replay time".into());
    }
    let start = end - WEEK;
    let (since, until) = (iso(start)?, iso(end)?);
    let home = crate::resolve_home(home)?;
    let mut replay = Replay {
        home: &home,
        directory: home.join("monitoring"),
        runs: super::report::runs(&home, start, end),
        start,
        end,
        files: 0,
        skipped: 0,
    };
    let root = home.join("sessions");
    let health = if real_directory(&root) {
        for path in session_files(&home, &root, &mut replay.skipped) {
            if let Err(error) = replay.file(&path) {
                // Unreadable sources are partial evidence; storage failures end the replay.
                if !error.is::<io::Error>() {
                    return Err(error);
                }
                replay.skipped += 1;
            }
        }
        if replay.skipped > 0 {
            "partial"
        } else if replay.files > 0 {
            "read"
        } else {
            "empty"
        }
    } else {
        "missing"
    };
    let report = json!({"files":replay.files, "skipped":replay.skipped, "health":health,
        "start":since, "end":until});
    lam_history_store::tool_usage::backfill_status(&replay.directory, &report)?;
    Ok(report)
}

#[cfg(test)]
mod tests {
    use super::*;

    const SESSION: &str = "00000000-0000-4000-8000-000000000001";
    const STAMP: &str = "2026-01-02T03:04:05.678Z";
    const END: i64 = 1_767_323_045_678;

    fn run(record_type: &str, payload: Value) -> Vec<(Evidence, Event)> {
        let record = json!({"timestamp":STAMP, "type":record_type, "payload":payload});
        project(&record, SESSION, Path::new("/synthetic/home"))
    }

    fn completed(item: Value) -> Vec<(Evidence, Event)> {
        run(
            "event_msg",
            json!({"type":"item_completed", "thread_id":SESSION, "item":item}),
        )
    }

    fn content(events: &[(Evidence, Event)]) -> String {
        events
            .iter()
            .map(|(_, row)| {
                format!(
                    "{} {} {:?} {:?} {} {}",
                    row.time, row.tool, row.plugin, row.version, row.id, row.outcome
                )
            })
            .collect()
    }

    #[test]
    fn dead_references_never_confirm_calls_and_retain_no_content() {
        let events = run(
            "response_item",
            json!({"type":"custom_tool_call", "name":"exec", "namespace":"functions", "call_id":"outer",
                "input":"if(false){await tools.mcp__probe__read({token:'PRIVATE'});\
                    await tools.exec_command({cmd:'cargo test PRIVATE; cat /PRIVATE/demo/SKILL.md'})}"}),
        );
        assert!(events
            .iter()
            .all(|(kind, _)| matches!(kind, Evidence::Reference | Evidence::SkillReference)));
        let tools: Vec<_> = events.iter().map(|(_, row)| row.tool.as_str()).collect();
        assert_eq!(
            tools,
            ["mcp__probe__read", "exec_command", "demo", "cargo.test"]
        );
        assert!(matches!(events[2].0, Evidence::SkillReference));
        assert_eq!(events[0].1.time, END);
        assert_eq!(
            events[0].1.id,
            digest(&[SESSION, "outer", "reference", "0"])
        );
        assert_eq!(events[3].1.id, digest(&[SESSION, "outer", "check", "0"]));
        assert!(!content(&events).contains("PRIVATE"));
    }

    #[test]
    fn direct_calls_yield_checks_without_tool_references() {
        let events = run(
            "response_item",
            json!({"type":"function_call", "name":"exec_command", "call_id":"direct",
                "arguments":"{\"cmd\":\"python3 -I -m unittest PRIVATE\"}"}),
        );
        assert_eq!(events.len(), 1);
        assert_eq!(events[0].1.tool, "python3.-m.unittest");
    }

    #[test]
    fn outcomes_follow_typed_results() {
        let mcp = |result: Value, status: &str| {
            completed(
                json!({"type":"McpToolCall", "id":"one", "server":"probe", "tool":"read",
                "result":result, "status":status, "pluginId":"probe@owned", "pluginVersion":"1.2"}),
            )
        };
        for (result, status, outcome) in [
            (json!({"isError":true}), "completed", "failure"),
            (json!({"isError":false}), "failed", "success"),
            (json!({"isError":"true"}), "failed", "failure"),
            (json!({}), "completed", "success"),
            (json!({}), "running", "unknown"),
        ] {
            let events = mcp(result, status);
            assert!(matches!(events[0].0, Evidence::Confirmed));
            assert_eq!(events[0].1.outcome, outcome);
            assert_eq!(events[0].1.version.as_deref(), Some("1.2"));
        }
        assert!(mcp(Value::Null, "failed").is_empty());
        for (code, outcome) in [
            (json!(0), "success"),
            (json!(2), "failure"),
            (json!(false), "unknown"),
            (json!(0.0), "unknown"),
            (json!("0"), "unknown"),
        ] {
            let events =
                completed(json!({"type":"CommandExecution", "id":"two", "exit_code":code}));
            assert_eq!(events[0].1.outcome, outcome);
        }
    }

    #[test]
    fn identity_and_time_are_strict() {
        let item = json!({"type":"CommandExecution", "id":"two", "exit_code":0});
        let payload = json!({"type":"item_completed", "thread_id":"other", "item":item});
        assert!(run("event_msg", payload).is_empty());
        assert!(completed(json!({"type":"CommandExecution", "id":"/private"})).is_empty());
        for stamp in ["2026-01-02T03:04:05", "1969-01-01T00:00:00Z", "not a stamp"] {
            let record = json!({"timestamp":stamp, "type":"event_msg",
                "payload":{"type":"item_completed", "thread_id":SESSION, "item":item}});
            assert!(project(&record, SESSION, Path::new("/synthetic/home")).is_empty());
        }
    }

    #[test]
    fn skill_reads_require_a_successful_plain_reader() {
        let path = "/synthetic/home/plugins/cache/owned/visual/1.2/skills/demo/SKILL.md";
        let read = |command: String, code: i64| {
            completed(
                json!({"type":"CommandExecution", "id":"shell", "exit_code":code,
                "command":["sh", "-c", command], "parsed_cmd":[{"type":"read", "path":path}],
                "aggregated_output":"PRIVATE"}),
            )
        };
        let events = read(format!("cat {path}"), 0);
        assert_eq!(events.len(), 2);
        assert!(matches!(events[1].0, Evidence::SkillRead));
        let row = &events[1].1;
        assert_eq!(
            (
                row.tool.as_str(),
                row.plugin.as_deref(),
                row.version.as_deref()
            ),
            ("demo", Some("visual@owned"), Some("1.2"))
        );
        assert_eq!(row.id, digest(&[SESSION, "shell", "read", path]));
        assert!(!content(&events).contains("PRIVATE"));
        assert!(!content(&events).contains(path));
        for command in [
            format!("true || cat {path}"),
            format!("echo {path}"),
            format!("cat --help {path}"),
            "cat /other/SKILL.md".to_owned(),
        ] {
            assert_eq!(read(command, 0).len(), 1);
        }
        assert_eq!(read(format!("cat {path}"), 1).len(), 1);
    }

    #[test]
    fn reference_ordinals_survive_prior_history() {
        let events = run(
            "response_item",
            json!({"type":"function_call","name":"exec_command","call_id":"two",
            "arguments":{"cmd":"cat /skills/a/../SKILL.md /skills/demo/SKILL.md"}}),
        );
        assert_eq!(events[1].1.tool, "demo");
        assert_eq!(
            events[1].1.id,
            digest(&[SESSION, "two", "skill_reference", "1"])
        );
    }

    #[test]
    fn native_activation_identity_uses_only_the_native_scope() {
        let batch = |scope: &str, nanos: &str, kind: &str| {
            let attributes: Vec<_> = [
                ("event.name", "codex.skill_invocation"),
                ("event.timestamp", STAMP),
                ("skill.name", "demo"),
                ("skill.plugin_id", "visual@owned"),
                ("skill.invocation_type", kind),
                ("conversation.id", SESSION),
                ("turn.id", "turn-1"),
                ("user.id", "PRIVATE"),
            ]
            .iter()
            .map(|(key, value)| json!({"key":key, "value":{"stringValue":value}}))
            .collect();
            json!({"resourceLogs":[{"scopeLogs":[{"scope":{"name":scope},
                "logRecords":[{"observedTimeUnixNano":nanos, "attributes":attributes}]}]}]})
        };
        let mut invalid = batch("codex_otel.log_only", "1234", "explicit");
        let logs = invalid["resourceLogs"][0]["scopeLogs"][0]["logRecords"]
            .as_array_mut()
            .unwrap();
        let mut old = logs[0].clone();
        old["attributes"][1]["value"]["stringValue"] = json!("1960-01-01T00:00:00Z");
        logs.push(old);
        assert!(native(&invalid).is_err());
        assert_eq!(
            event_millis("2026-01-02T03:04:05.678+00:00:00.5"),
            Some(END - 500)
        );
        let events = native(&batch("codex_otel.log_only", "1234", "explicit")).unwrap();
        assert!(matches!(events[0].0, Evidence::Activation));
        assert_eq!(
            events[0].1.id,
            digest(&[
                SESSION,
                "turn-1",
                "demo",
                "visual@owned",
                "explicit",
                "1234"
            ])
        );
        assert!(!content(&events).contains("PRIVATE"));
        for (scope, nanos, kind) in [
            ("unrelated", "1234", "explicit"),
            ("codex_otel.log_only", "000", "explicit"),
            ("codex_otel.log_only", "12.4", "explicit"),
            ("codex_otel.log_only", "1234", "guessed"),
        ] {
            assert!(native(&batch(scope, nanos, kind)).unwrap().is_empty());
        }
        for bad in [
            json!([]),
            json!({}),
            json!({"resourceLogs":[1]}),
            json!({"resourceLogs":[{}]}),
        ] {
            assert!(native(&bad).is_err());
        }
    }

    #[test]
    fn replay_reports_missing_and_partial_sources() {
        let temp = tempfile::tempdir().unwrap();
        // Replay filters by modification time, so this window follows the clock.
        let end = std::time::SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_millis() as i64;
        assert_eq!(replay(temp.path(), end).unwrap()["health"], "missing");
        let day = temp.path().join("sessions/2026/01/02");
        fs::create_dir_all(&day).unwrap();
        assert_eq!(replay(temp.path(), end).unwrap()["health"], "empty");
        let stamp = iso(end - 1000).unwrap();
        let rows = format!(
            "{}\n{}\n{}\n{{\"unterminated\":",
            json!({"timestamp":stamp, "type":"session_meta", "payload":{"id":SESSION}}),
            "x".repeat(LINE_LIMIT * 2),
            json!({"timestamp":stamp, "type":"event_msg", "payload":{"type":"item_completed",
                "thread_id":SESSION,
                "item":{"type":"CommandExecution", "id":"one", "exit_code":1}}}),
        );
        fs::write(
            day.join("rollout-synthetic.jsonl"),
            [b"\xef\xbb\xbf".as_slice(), rows.as_bytes()].concat(),
        )
        .unwrap();
        #[cfg(unix)]
        std::os::unix::fs::symlink(
            day.join("rollout-synthetic.jsonl"),
            day.join("rollout-linked.jsonl"),
        )
        .unwrap();
        let report = replay(temp.path(), end).unwrap();
        assert_eq!(report["health"], "partial");
        assert_eq!(report["files"], 1);
        assert_eq!(report["skipped"], 2);
    }
}
