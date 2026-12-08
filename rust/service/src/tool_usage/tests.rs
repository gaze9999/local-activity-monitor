use super::*;
use lam_history_store::tool_usage::{digest, iso};
use lam_history_store::{Access, Store, FILE_NAME};
use rusqlite::{params, Connection};
use serde_json::json;
use std::sync::{Arc, Barrier};
use tempfile::tempdir;

fn sample(time: i64, call: &str) -> Event {
    Event {
        time,
        tool: "mcp__probe__read".into(),
        plugin: None,
        version: None,
        id: digest(&["session", call]),
        outcome: "unknown".into(),
    }
}
fn total(v: &Value) -> &Value {
    v["rows"]
        .as_array()
        .unwrap()
        .iter()
        .find(|r| r["group"] == "total")
        .unwrap()
}

#[test]
fn python_summary_and_persisted_fields_match_at_fixed_cutoff() {
    let f: Value =
        serde_json::from_str(include_str!("../../tests/fixtures/tool_usage.json")).unwrap();
    let temp = tempdir().unwrap();
    let home = temp.path().canonicalize().unwrap();
    let dir = home.join("monitoring");
    Store::open(&dir, Access::ReadWrite).unwrap();
    let db = Connection::open(dir.join(FILE_NAME)).unwrap();
    db.execute(
        "INSERT INTO history_state VALUES('activity','{\"retention_days\":0}',0)",
        [],
    )
    .unwrap();
    for value in f["hooks"].as_array().unwrap() {
        write(
            &dir,
            &[(
                Evidence::Confirmed,
                serde_json::from_value(value.clone()).unwrap(),
            )],
            Source::Hook,
            None,
            None,
        )
        .unwrap();
    }
    for record in f["records"].as_array().unwrap() {
        let events = projection::project(
            record,
            f["session"].as_str().unwrap(),
            Path::new("/usage-fixture"),
        );
        write(&dir, &events, Source::Session, None, None).unwrap();
    }
    for _ in 0..2 {
        write(
            &dir,
            &projection::native(&f["native"]).unwrap(),
            Source::NativeSkill,
            None,
            None,
        )
        .unwrap();
    }
    let end = f["end"].as_i64().unwrap();
    let summary = report::summary(&home, end, &["team".into(), "unused".into()]).unwrap();
    assert_eq!(summary, f["expected"]);
    for row in db
        .prepare("SELECT payload FROM history_items WHERE namespace='tool_usage'")
        .unwrap()
        .query_map([], |r| r.get::<_, String>(0))
        .unwrap()
    {
        let raw = row.unwrap();
        assert!(!raw.contains("PRIVATE") && !raw.contains("/usage-fixture"));
        let event: Event = serde_json::from_str(&raw).unwrap();
        assert!(event.valid());
        assert_eq!(
            serde_json::from_str::<Value>(&raw)
                .unwrap()
                .as_object()
                .unwrap()
                .len(),
            6
        );
    }
    let mut store = Store::open(&dir, Access::ReadWrite).unwrap().unwrap();
    store.prune(&iso(end).unwrap(), 500).unwrap();
    assert_eq!(
        report::summary(&home, end, &[]).unwrap()["retained_confirmed"],
        1
    );
}

#[test]
fn concurrent_first_writers_and_stale_source() {
    let temp = tempdir().unwrap();
    let home = temp.path().canonicalize().unwrap();
    let dir = home.join("monitoring");
    let end = now();
    let gate = Arc::new(Barrier::new(8));
    std::thread::scope(|scope| {
        for i in 0..8 {
            let dir = &dir;
            let gate = gate.clone();
            scope.spawn(move || {
                let row = sample(end - WEEK - 1, &(i / 2).to_string());
                gate.wait();
                write(dir, &[(Evidence::Confirmed, row)], Source::Hook, None, None).unwrap();
            });
        }
    });
    let db = Connection::open(dir.join(FILE_NAME)).unwrap();
    assert_eq!(
        db.query_row("SELECT count(*) FROM history_items", [], |r| r
            .get::<_, i64>(0))
            .unwrap(),
        4
    );
    let mut s = report::summary(&home, end, &[]).unwrap();
    assert_eq!(s["sources"]["hook"]["state"], "stale");
    assert!(total(&s)["confirmed"].is_null());
    let mut row = sample(end, "new");
    row.outcome = "success".into();
    write(
        &dir,
        &[(Evidence::Confirmed, row)],
        Source::Session,
        None,
        None,
    )
    .unwrap();
    s = report::summary(&home, end, &[]).unwrap();
    assert_eq!(total(&s)["failure"], 0);
    assert!(s["opportunities"].is_null());
}

#[test]
fn only_unambiguous_scheduler_runs_receive_calls() {
    let temp = tempdir().unwrap();
    let home = temp.path().canonicalize().unwrap();
    let dir = home.join("monitoring");
    let end = now();
    let thread = "00000000-0000-4000-8000-000000000001";
    std::fs::create_dir(home.join("sqlite")).unwrap();
    let db = Connection::open(home.join("sqlite/codex-dev.db")).unwrap();
    db.execute_batch("CREATE TABLE automations(id,project_id,plugin_template_id); CREATE TABLE automation_runs(automation_id,thread_id,created_at); INSERT INTO automations VALUES('a','project','review'),('b','project',NULL)").unwrap();
    db.execute("INSERT INTO automation_runs VALUES('a',?,?),('b','00000000-0000-4000-8000-000000000002',?)",params![thread,end,end]).unwrap();
    let row = sample(end, "first");
    write(
        &dir,
        &[(Evidence::Confirmed, row)],
        Source::Session,
        None,
        Some(thread),
    )
    .unwrap();
    let summary = report::summary(&home, end, &[]).unwrap();
    assert_eq!(
        summary["workflows"],
        json!([{"project":"project","category":"review","opportunities":1,"tools":{"mcp__probe__read":1}}])
    );
    db.execute(
        "INSERT INTO automation_runs VALUES('a',?,?)",
        params![thread, end],
    )
    .unwrap();
    assert_eq!(
        report::summary(&home, end, &[]).unwrap()["workflows"],
        json!([])
    );
}

#[test]
fn hook_rejects_unprojected_or_unattributed_fields() {
    let e = serde_json::to_value(sample(now(), "first")).unwrap();
    for key in ["time", "tool", "plugin", "version", "id", "outcome"] {
        let mut v = e.clone();
        v.as_object_mut().unwrap().remove(key);
        assert!(serde_json::from_value::<Event>(v).is_err(), "{key}");
    }
    let mut v = e.clone();
    v["command"] = json!("PRIVATE");
    assert!(serde_json::from_value::<Event>(v).is_err());
    for (k, v) in [
        ("version", json!("1.2")),
        ("tool", json!("/private/path")),
        ("outcome", json!("ok")),
    ] {
        let mut data = e.clone();
        data[k] = v;
        assert!(!serde_json::from_value::<Event>(data).unwrap().valid());
    }
}
