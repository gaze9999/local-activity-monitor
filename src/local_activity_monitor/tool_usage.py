"""Local, content-free projections of native Codex events and literal references."""
from collections import Counter
from contextlib import closing
from datetime import datetime, timezone
import hashlib
import json
from itertools import chain
from pathlib import PurePosixPath
import re
import sqlite3
import shlex
import time

from .codex_plugins import read_plugins
from .codex_schedules import categorized_runs
from .history_store import HistoryStore
from .operation_records import invocations, workflow_operations

NAME = re.compile(r"[A-Za-z0-9_.-]{1,256}\Z")
PLUGIN = re.compile(r"[\w.-]{1,100}@[\w.-]{1,100}\Z", re.ASCII)
VERSION = re.compile(r"[0-9]+(?:\.[0-9]+)*(?:[-+][\w.-]+)?\Z", re.ASCII)
FIELDS = {"time", "tool", "plugin", "version", "id", "outcome"}
SECTIONS = ("confirmed", "reference", "skill_read", "activation", "skill_reference")
OUTCOMES = ("success", "failure", "unknown")
NANOS = re.compile(r"[0-9]{1,20}\Z")
ID = re.compile(r"[0-9a-f]{64}\Z")
WEEK = 7 * 86400000


def valid(pattern, value):
    return isinstance(value, str) and bool(pattern.fullmatch(value))


def digest(*parts):
    return hashlib.sha256("\0".join(parts).encode()).hexdigest()


def iso(ms):
    return datetime.fromtimestamp(ms / 1000, timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def millis(value):
    if not isinstance(value, str) or len(value) > 40:
        return None
    try:
        stamp = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return int(stamp.timestamp() * 1000) if stamp.tzinfo else None
    except (ValueError, OverflowError, OSError):
        return None


def validate(row):
    if (not isinstance(row, dict) or row.keys() != FIELDS
            or type(row["time"]) is not int or not 0 < row["time"] < 253402300799000
            or not valid(NAME, row["tool"]) or not valid(ID, row["id"])
            or row["outcome"] not in OUTCOMES
            or row["plugin"] is not None and not valid(PLUGIN, row["plugin"])
            or row["version"] is not None and (not row["plugin"] or not valid(VERSION, row["version"]))):
        raise ValueError("Invalid tool usage projection")
    return row


def skill_owner(path, home):
    parts = path.parts
    root = PurePosixPath((home / "plugins/cache").as_posix()).parts
    owner = revision = None
    if parts[:len(root)] == root and len(parts) == len(root) + 6 and parts[-3] == "skills":
        candidate = parts[-5] + "@" + parts[-6]
        if valid(PLUGIN, candidate):
            owner = candidate
            revision = parts[-4] if valid(VERSION, parts[-4]) else None
    return owner, revision


def project(record, session, home):
    """Use native completion identities. A source expression only yields references."""
    payload = record.get("payload")
    if not isinstance(payload, dict) or not isinstance(session, str) or not session:
        return
    stamp = millis(record.get("timestamp"))
    if not stamp:
        return
    kind = payload.get("type")
    item = payload.get("item")
    if record.get("type") == "response_item" and kind in ("custom_tool_call", "function_call"):
        identity = payload.get("call_id")
        if not valid(NAME, identity):
            return
        calls = invocations(payload)
        for i, (tool, _, nested) in enumerate(calls):
            if nested and valid(NAME, tool):
                yield "reference", dict(time=stamp, tool=tool, plugin=None, version=None,
                                        id=digest(session, identity, "reference", str(i)), outcome="unknown")
        skills, checks = workflow_operations(payload, calls=calls, include_paths=True)
        for i, entry in enumerate(skills):
            path = PurePosixPath(entry["doc_path"].replace("\\", "/"))
            if path.name == "SKILL.md" and valid(NAME, path.parent.name):
                owner, revision = skill_owner(path, home)
                yield "skill_reference", dict(time=stamp, tool=path.parent.name, plugin=owner, version=revision,
                                              id=digest(session, identity, "skill_reference", str(i)), outcome="unknown")
        for i, check in enumerate(checks):
            # Only canonical check IDs are retained, never the original command.
            words = check["operation"].split()
            name = ".".join(words)
            if valid(NAME, name):
                yield "reference", dict(time=stamp, tool=name, plugin=None, version=None,
                                        id=digest(session, identity, "check", str(i)), outcome="unknown")
        return
    if (record.get("type") != "event_msg" or kind != "item_completed" or not isinstance(item, dict)
            or payload.get("thread_id") != session or not valid(NAME, item.get("id"))):
        return
    identity = item["id"]
    plugin = item.get("pluginId")
    plugin = plugin if valid(PLUGIN, plugin) else None
    version = item.get("pluginVersion")
    version = version if plugin and valid(VERSION, version) else None
    if item.get("type") == "McpToolCall":
        if not all(valid(NAME, item.get(k)) for k in ("server", "tool")) or not isinstance(item.get("result"), dict):
            return
        tool = "mcp__" + item["server"] + "__" + item["tool"]
        if not valid(NAME, tool):
            return
        flag = item["result"].get("isError")
        outcome = ("failure" if flag else "success") if type(flag) is bool else {"completed":"success", "failed":"failure"}.get(item.get("status"), "unknown")
    elif item.get("type") == "CommandExecution":
        tool = "Bash"
        code = item.get("exit_code")
        outcome = ("success" if code == 0 else "failure") if type(code) is int else "unknown"
    else:
        return
    yield "confirmed", dict(time=stamp, tool=tool, plugin=plugin, version=version,
                            id=digest(session, identity), outcome=outcome)
    if tool != "Bash" or outcome != "success" or not isinstance(item.get("parsed_cmd"), list):
        return
    # Require one plain reader invocation. Conditional branches can appear in parsed_cmd.
    argv = item.get("command")
    if not isinstance(argv, list) or not argv or not isinstance(argv[-1], str):
        return
    raw = argv[-1]
    if any(char in raw for char in ";&|<>`$\n"):
        return
    try:
        words = shlex.split(raw)
    except ValueError:
        return
    if not words or words[0] not in ("cat", "sed", "more", "Get-Content", "type"):
        return
    if any(word in ("--help", "--version") for word in words[1:]):
        return
    for cmd in item["parsed_cmd"]:
        if not isinstance(cmd, dict) or cmd.get("type") != "read" or not isinstance(cmd.get("path"), str):
            continue
        path = PurePosixPath(cmd["path"].replace("\\", "/"))
        if str(cmd["path"]) not in words or path.name != "SKILL.md" or not valid(NAME, path.parent.name):
            continue
        skill = path.parent.name
        owner, revision = skill_owner(path, home)
        yield "skill_read", dict(time=stamp, tool=skill, plugin=owner, version=revision,
                                 id=digest(session, identity, "read", str(path)), outcome="unknown")


def native_activations(batch):
    """Project only the native Codex log scope and event, discarding all other attributes."""
    def objects(value):
        if not isinstance(value, list) or not all(isinstance(v, dict) for v in value):
            raise ValueError("Invalid local log batch")
        return value

    if not isinstance(batch, dict):
        raise ValueError("Invalid local log batch")
    for resource in objects(batch.get("resourceLogs")):
        for scope in objects(resource.get("scopeLogs")):
            descriptor = scope.get("scope")
            if not isinstance(descriptor, dict) or descriptor.get("name") != "codex_otel.log_only":
                continue
            for rec in objects(scope.get("logRecords")):
                attrs = {a["key"]:a["value"].get("stringValue") for a in objects(rec.get("attributes", []))
                         if isinstance(a.get("key"), str) and isinstance(a.get("value"), dict)}
                if attrs.get("event.name") != "codex.skill_invocation":
                    continue
                skill, plugin = attrs.get("skill.name"), attrs.get("skill.plugin_id")
                session, turn = attrs.get("conversation.id"), attrs.get("turn.id")
                kind = attrs.get("skill.invocation_type")
                stamp = millis(attrs.get("event.timestamp"))
                if (not all(valid(NAME, field) for field in (session, turn, skill)) or not stamp
                        or kind not in ("explicit", "implicit")):
                    continue
                plugin = plugin if valid(PLUGIN, plugin) else None
                instant = rec.get("observedTimeUnixNano")
                if not valid(NANOS, instant) or int(instant) == 0:
                    continue
                yield "activation", dict(time=stamp, tool=skill, plugin=plugin,
                                         version=None, id=digest(session, turn, skill, plugin or "", kind, instant),
                                         outcome="unknown")


class ToolUsage:
    def __init__(self, home, storage=None):
        self.home = home.resolve()
        self.store = HistoryStore((storage or home / "monitoring") / "lam-history.sqlite3", "tool_usage")

    def backfill_status(self, fields):
        with closing(self.store.connect(write=True, timeout=3)) as db, db:
            db.execute("INSERT OR REPLACE INTO history_state VALUES('tool_usage_backfill',?,?)",
                       (json.dumps(fields), time.time_ns()))

    def write(self, events, source, observed=None, run=None):
        rows = []
        for section, row in events:
            validate(row)
            if section not in SECTIONS:
                raise ValueError("Invalid evidence type")
            rows.append((section, row))
        if not rows and observed is None:
            return
        if source not in ("hook", "session", "native_skill"):
            raise ValueError("Invalid evidence source")
        latest = max([observed or 0, *(row["time"] for _, row in rows)])
        with closing(self.store.connect(write=True, timeout=3)) as db, db:
            db.execute("BEGIN IMMEDIATE")
            settings = db.execute("SELECT metadata FROM history_state WHERE namespace='activity'").fetchone()
            days = json.loads(settings[0]).get("retention_days", 90) if settings else 90
            boundary = int(time.time()*1000) - days*86400000 if days else 0
            for section, row in rows:
                if row["time"] < boundary:
                    continue
                old = db.execute("SELECT payload FROM history_items WHERE namespace='tool_usage' AND section=? AND item_key=?",
                                 (section, row["id"])).fetchone()
                if section == "confirmed" and run:
                    db.execute("INSERT OR IGNORE INTO history_items(namespace,section,item_key,ordinal,event_time,payload) "
                               "VALUES('tool_usage','run_member',?,0,?,?)",
                               (row["id"], iso(row["time"]), json.dumps({"run": digest(run)})))
                if old:
                    prev = validate(json.loads(old[0]))
                    if prev["tool"] != row["tool"]:
                        continue
                    owner = prev["plugin"] or row["plugin"]
                    revision = prev["version"] or (row["version"] if row["plugin"] == owner else None)
                    row = dict(row, time=min(prev["time"], row["time"]), plugin=owner,
                               version=revision,
                               outcome=row["outcome"] if prev["outcome"] == "unknown" else prev["outcome"])
                    if row == prev:
                        continue
                db.execute("INSERT OR REPLACE INTO history_items(namespace,section,item_key,ordinal,event_time,payload) "
                           "VALUES('tool_usage',?,?,0,?,?)", (section, row["id"], iso(row["time"]), json.dumps(row, separators=(",", ":"))))
            state = db.execute("SELECT metadata FROM history_state WHERE namespace='tool_usage'").fetchone()
            health = json.loads(state[0]) if state else {}
            health[source] = max(latest, health.get(source, 0))
            db.execute("INSERT OR REPLACE INTO history_state VALUES('tool_usage',?,?)", (json.dumps(health), time.time_ns()))
            if days:
                db.execute("DELETE FROM history_items WHERE rowid IN (SELECT rowid FROM history_items WHERE "
                           "namespace='tool_usage' AND event_time<? ORDER BY event_time LIMIT 500)", (iso(boundary),))

    def summary(self, end=None, providers=()):
        end = int(time.time()*1000) if end is None else end
        counts, health, backfill = {}, {}, None
        runs = categorized_runs(self.home, end-WEEK, end)
        workflows = {}
        for category in (runs or {}).values():
            workflows.setdefault(category, {"tasks":0, "tools":Counter()})["tasks"] += 1
        def add(group, key, evidence, outcome, n, owner=None):
            counter = counts.setdefault((group, key, owner), Counter())
            counter["reference" if evidence == "skill_reference" else evidence] += n
            if evidence == "confirmed":
                counter[outcome] += n
        if self.store.path.exists():
            with closing(self.store.connect()) as db:
                db.execute("BEGIN")
                state = db.execute("SELECT metadata FROM history_state WHERE namespace='tool_usage'").fetchone()
                health = json.loads(state[0]) if state else {}
                saved = db.execute("SELECT metadata FROM history_state WHERE namespace='tool_usage_backfill'").fetchone()
                backfill = json.loads(saved[0]) if saved else None
                if runs:
                    categories = {digest(thread):category for thread, category in runs.items()}
                    members = db.execute("SELECT json_extract(m.payload,'$.run'),json_extract(c.payload,'$.tool'),count(*) "
                                         "FROM history_items m JOIN history_items c ON c.namespace=m.namespace AND c.item_key=m.item_key "
                                         "WHERE m.namespace='tool_usage' AND m.section='run_member' AND c.section='confirmed' "
                                         "AND c.event_time BETWEEN ? AND ? GROUP BY 1,2", (iso(end-WEEK), iso(end)))
                    for run_id, tool, count in members:
                        if run_id in categories:
                            workflows[categories[run_id]]["tools"][tool] += count
                rows = db.execute("SELECT section,json_extract(payload,'$.tool'),json_extract(payload,'$.plugin'),"
                                  "json_extract(payload,'$.outcome'),count(*) FROM history_items WHERE namespace='tool_usage' "
                                  "AND section IN ('confirmed','reference','skill_read','activation','skill_reference') AND event_time>=? AND event_time<=? GROUP BY 1,2,3,4", (iso(end-WEEK), iso(end)))
                for evidence, tool, plugin, outcome, n in rows:
                    add("skill" if evidence in ("skill_read", "activation", "skill_reference") else "tool", tool, evidence, outcome, n, plugin)
                    add("plugin", plugin, evidence, outcome, n)
                    add("total", None, evidence, outcome, n)
        inventory = read_plugins(self.home)["items"] if providers else []
        owned = {p["id"] for p in inventory if p["enabled"] and p["provider"] in providers}
        for p in inventory:
            if p["id"] in owned:
                counts.setdefault(("plugin", p["id"], None), Counter())
                for skill in p["skills"] or []:
                    counts.setdefault(("skill", skill, p["id"]), Counter())
        counts.setdefault(("total", None, None), Counter())
        fresh = {key: {"latest": health.get(key), "state": "unobserved" if key not in health else
                      "stale" if health[key] < end-WEEK else "observed"} for key in ("hook", "session", "native_skill")}
        def result(item):
            group, key, plugin = item
            owner = key if group == "plugin" else plugin
            c = counts[item]
            return dict(group=group, name=key, plugin=plugin, owned=owner.split("@")[-1] in providers if providers and owner else None,
                        confirmed=c.get("confirmed"), references=c.get("reference"), skill_reads=c.get("skill_read"),
                        native_activations=c.get("activation"), success=c["success"] if c["confirmed"] else None,
                        failure=c["failure"] if c["confirmed"] else None, unknown=c["unknown"] if c["confirmed"] else None)
        return dict(start=iso(end-WEEK), end=iso(end), sources=fresh, backfill=backfill, retained_confirmed=counts[("total", None, None)]["confirmed"], opportunities=None,
                    workflows=[dict(project=k[0], category=k[1], opportunities=v["tasks"], tools=dict(v["tools"]))
                               for k, v in sorted(workflows.items())],
                    rows=[result(key) for key in sorted(counts, key=lambda x:(x[0], x[1] or "", x[2] or ""))])


def replay(usage, end=None):
    """Explicit seven-day backfill. Inspect only session metadata and tool record kinds."""
    end = int(time.time()*1000) if end is None else end
    runs = categorized_runs(usage.home, end-WEEK, end) or {}
    root = usage.home / "sessions"
    if not root.is_dir() or root.resolve() != root.absolute():
        report = {"files":0, "health":"missing", "skipped":0, "start":iso(end-WEEK), "end":iso(end)}
        usage.backfill_status(report)
        return report
    files = skipped = 0
    archived = usage.home / "archived_sessions"
    archives = archived.glob("rollout-*.jsonl") if archived.resolve() == archived.absolute() else ()
    for path in chain(root.glob("*/*/*/rollout-*.jsonl"), archives):
        if path.resolve() != path.absolute() or not path.is_file():
            continue
        try:
            if path.stat().st_mtime * 1000 < end-WEEK:
                continue
            session, latest, batch = None, None, []
            with path.open("rb") as stream:
                while raw := stream.readline(1024*1024+1):
                    if len(raw) > 1024*1024 or not raw.endswith(b"\n"):
                        while raw and not raw.endswith(b"\n"):
                            raw = stream.readline(1024*1024+1)
                        skipped += 1
                        continue
                    try:
                        record = json.loads(raw)
                        if not isinstance(record, dict) or not isinstance(record.get("payload"), dict):
                            continue
                        if record.get("type") == "session_meta":
                            session = record["payload"].get("id")
                        stamp = millis(record.get("timestamp"))
                        if not stamp or not end-WEEK <= stamp <= end or not valid(NAME, session):
                            continue
                        if latest is None:
                            files += 1
                        latest = max(latest or 0, stamp)
                        batch.extend(project(record, session, usage.home))
                    except (ValueError, RecursionError):
                        skipped += 1
                    if len(batch) >= 256:
                        usage.write(batch, "session", latest, session if session in runs else None)
                        batch.clear()
            usage.write(batch, "session", latest, session if session in runs else None)
        except OSError:
            skipped += 1
    report = {"files":files, "skipped":skipped, "health":"partial" if skipped else "read" if files else "empty",
              "start":iso(end-WEEK), "end":iso(end)}
    usage.backfill_status(report)
    return report
