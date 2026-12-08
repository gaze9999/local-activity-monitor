use lam_history_store::tool_usage::{digest, iso, name, window, WEEK};
use rusqlite::{params, Connection, OpenFlags};
use serde_json::{json, Value};
use std::{
    collections::{BTreeMap, HashMap},
    path::Path,
};
type Category = (String, String);
pub type Error = Box<dyn std::error::Error + Send + Sync>;

pub fn runs(home: &Path, start: i64, end: i64) -> HashMap<String, Category> {
    fn query(home: &Path, start: i64, end: i64) -> Option<HashMap<String, Category>> {
        let path = home.join("sqlite/codex-dev.db");
        if path
            .ancestors()
            .any(|p| std::fs::symlink_metadata(p).map_or(true, |m| crate::sessions::redirected(&m)))
            || !path.is_file()
        {
            return None;
        }
        let db = Connection::open_with_flags(
            path,
            OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NOFOLLOW,
        )
        .ok()?;
        db.busy_timeout(std::time::Duration::from_millis(200))
            .ok()?;
        let mut stmt = db
            .prepare(
                "SELECT r.thread_id,a.project_id,a.plugin_template_id FROM automation_runs r
             JOIN automations a ON a.id=r.automation_id
             WHERE (r.created_at BETWEEN ? AND ? OR r.created_at BETWEEN ? AND ?)
             AND a.project_id IS NOT NULL AND a.plugin_template_id IS NOT NULL LIMIT 10001",
            )
            .ok()?;
        let mut rows = stmt
            .query(params![start, end, (start + 999) / 1000, end / 1000])
            .ok()?;
        let mut map = HashMap::new();
        let mut n = 0;
        while let Some(row) = rows.next().ok()? {
            n += 1;
            if n > 10000 {
                return None;
            }
            let (Ok(thread), Ok(project), Ok(category)) = (
                row.get::<_, String>(0),
                row.get::<_, String>(1),
                row.get::<_, String>(2),
            ) else {
                continue;
            };
            if thread.len() == 36
                && thread.bytes().all(|b| b == b'-' || b.is_ascii_hexdigit())
                && [&project, &category]
                    .iter()
                    .all(|s| name(s) && s.len() <= 100)
            {
                map.entry(thread)
                    .and_modify(|x| *x = None)
                    .or_insert(Some((project, category)));
            }
        }
        Some(map.into_iter().filter_map(|(k, v)| Some((k, v?))).collect())
    }
    query(home, start, end).unwrap_or_default()
}
pub fn summary(home: &Path, end: i64, providers: &[String]) -> Result<Value, Error> {
    let start = end - WEEK;
    let window = window(&home.join("monitoring"), start, end)?;
    let mut workflows: BTreeMap<Category, (u64, BTreeMap<String, i64>)> = BTreeMap::new();
    let runs: HashMap<_, _> = runs(home, start, end)
        .into_iter()
        .map(|(thread, category)| {
            workflows.entry(category.clone()).or_default().0 += 1;
            (digest(&[&thread]), category)
        })
        .collect();
    for (run, tool, n) in window.members {
        if let Some(w) = runs.get(&run).and_then(|c| workflows.get_mut(c)) {
            *w.1.entry(tool).or_default() += n
        }
    }
    let workflows: Vec<_> = workflows.into_iter().map(|((project, category), (n, tools))| {
        json!({"project":project, "category":category, "opportunities":n, "tools":tools})
    }).collect();
    let total = ("total", None, None);
    let mut groups: BTreeMap<_, BTreeMap<String, i64>> = BTreeMap::new();
    groups.entry(total.clone()).or_default();
    for (section, tool, plugin, outcome, n) in window.counts {
        let group = if matches!(
            section.as_str(),
            "skill_read" | "activation" | "skill_reference"
        ) {
            "skill"
        } else {
            "tool"
        };
        let section = if section == "skill_reference" {
            "reference"
        } else {
            &section
        };
        for key in [
            (group, Some(tool), plugin.clone()),
            ("plugin", plugin, None),
            total.clone(),
        ] {
            let counts = groups.entry(key).or_default();
            *counts.entry(section.into()).or_default() += n;
            if section == "confirmed" {
                *counts.entry(outcome.clone()).or_default() += n
            }
        }
    }
    if !providers.is_empty() {
        let inventory = crate::sessions::plugins::scan(home).0;
        for p in inventory["items"].as_array().into_iter().flatten() {
            if p["enabled"] != true || !providers.iter().any(|v| p["provider"] == v.as_str()) {
                continue;
            }
            let Some(id) = p["id"].as_str() else { continue };
            groups
                .entry(("plugin", Some(id.to_owned()), None))
                .or_default();
            for skill in p["skills"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(Value::as_str)
            {
                groups
                    .entry(("skill", Some(skill.into()), Some(id.into())))
                    .or_default();
            }
        }
    }
    let retained = groups[&total].get("confirmed").copied().unwrap_or(0);
    let rows: Vec<_> = groups.into_iter().map(|((group, name, plugin), counts)| {
        let owner = if group == "plugin" { &name } else { &plugin };
        let owned = owner.as_deref().filter(|_| !providers.is_empty()).map(|owner| {
            providers.iter().any(|provider| owner.rsplit('@').next() == Some(provider.as_str()))
        });
        let outcome = |key: &str| counts.get("confirmed").map(|_| counts.get(key).copied().unwrap_or(0));
        json!({
            "group":group, "name":name, "plugin":plugin, "owned":owned,
            "confirmed":counts.get("confirmed"), "references":counts.get("reference"),
            "skill_reads":counts.get("skill_read"), "native_activations":counts.get("activation"),
            "success":outcome("success"), "failure":outcome("failure"), "unknown":outcome("unknown"),
        })
    }).collect();
    let mut sources = json!({});
    for key in ["hook", "session", "native_skill"] {
        let latest = window.health[key].as_i64();
        let state = match latest {
            None => "unobserved",
            Some(ms) if ms < start => "stale",
            _ => "observed",
        };
        sources[key] = json!({"latest":latest,"state":state});
    }
    Ok(json!({
        "start":iso(start)?, "end":iso(end)?, "sources":sources, "backfill":window.backfill,
        "retained_confirmed":retained, "opportunities":null, "workflows":workflows, "rows":rows,
    }))
}
