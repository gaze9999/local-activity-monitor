pub mod projection;
pub mod report;
use lam_history_store::tool_usage::{now, write, Event, Evidence, Source, WEEK};
use serde_json::Value;
use std::{
    collections::{BTreeMap, HashMap},
    io::{self, Read},
    ops::Range,
    path::Path,
    time::{Duration, Instant},
};

#[derive(Clone, Copy)]
pub enum Mode {
    Record,
    Import,
    Summary,
}
pub fn command(home: &Path, mode: Mode, providers: &[String]) -> Result<(), report::Error> {
    let end = now();
    if matches!(mode, Mode::Record) {
        let mut bytes = Vec::new();
        io::stdin().lock().take(2049).read_to_end(&mut bytes)?;
        if bytes.len() > 2048 {
            return Err("Invalid projection".into());
        }
        let event: Event = serde_json::from_slice(&bytes).map_err(|_| "Invalid projection")?;
        write(
            &home.join("monitoring"),
            &[(Evidence::Confirmed, event)],
            Source::Hook,
            None,
            None,
        )?;
    } else {
        if matches!(mode, Mode::Import) {
            eprintln!("{}", projection::replay(home, end)?);
        }
        println!("{}", report::summary(home, end, providers)?);
    }
    Ok(())
}

#[derive(Default)]
pub struct Live {
    runs: HashMap<String, (String, String)>,
    checked: Option<Instant>,
}
impl Live {
    /// Commit evidence before the caller advances its in-memory or saved cursor.
    pub fn collect(
        &mut self,
        home: &Path,
        data: &[u8],
        mut lines: Range<usize>,
        id: Option<&str>,
    ) -> io::Result<()> {
        let mut session = id.map(str::to_owned);
        let mut batches = BTreeMap::<String, Vec<(Evidence, Event)>>::new();
        while let Some((_, line)) =
            lam_session_core::next_line(data, &mut lines, lam_session_core::LINE_LIMIT, false)
        {
            let Ok(record) =
                serde_json::from_slice::<Value>(line.strip_prefix(b"\xef\xbb\xbf").unwrap_or(line))
            else {
                continue;
            };
            if record["type"] == "session_meta" {
                if let Some(id) = record["payload"]["id"]
                    .as_str()
                    .filter(|id| crate::sessions::session_uuid(id))
                {
                    session = Some(id.to_owned());
                }
                continue;
            }
            if let Some(id) = session.as_deref() {
                let events = projection::project(&record, id, home);
                if !events.is_empty() {
                    batches.entry(id.to_owned()).or_default().extend(events);
                }
            }
        }
        if batches.is_empty() {
            return Ok(());
        }
        if self
            .checked
            .is_none_or(|t| t.elapsed() >= Duration::from_secs(60))
        {
            let end = now();
            self.runs = report::runs(home, end - WEEK, end);
            self.checked = Some(Instant::now());
        }
        for (session, batch) in batches {
            write(
                &home.join("monitoring"),
                &batch,
                Source::Session,
                None,
                self.runs.contains_key(&session).then_some(session.as_str()),
            )
            .map_err(io::Error::other)?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests;
