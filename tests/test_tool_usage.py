import json
from contextlib import closing
from pathlib import Path
import sqlite3
import tempfile
import time
import unittest

from local_activity_monitor.tool_usage import FIELDS, WEEK, ToolUsage, digest, iso, native_activations, project

SESSION = "00000000-0000-4000-8000-000000000001"


class ToolUsageTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.home = Path(temp.name)
        self.usage = ToolUsage(self.home)
        self.end = int(time.time()*1000)
        self.event = dict(time=self.end-500, tool="mcp__probe__read", plugin=None, version=None,
                          id=digest(SESSION, "direct"), outcome="unknown")

    def total(self, usage=None):
        rows = (usage or self.usage).summary(self.end)["rows"]
        return next(row for row in rows if row["group"] == "total")

    def record(self, item, kind="event_msg"):
        record = dict(timestamp=iso(self.end), type=kind, payload=item)
        return list(project(record, SESSION, self.home))

    def test_dead_reference_cannot_confirm_call(self):
        events = self.record(dict(type="custom_tool_call", name="exec", namespace="functions", call_id="outer",
                                  input="if(false){await tools.mcp__probe__read({token:'sensitive'})}"), "response_item")
        self.usage.write(events, "session")
        self.assertEqual(self.total()["references"], 1)
        self.assertIsNone(self.total()["confirmed"])

    def test_completed_skill_read_is_separate_from_native_activation(self):
        path = str(self.home / "plugins/cache/owned/visual/1.2/skills/demo/SKILL.md")
        cmd = "cat " + path
        item = dict(type="CommandExecution", id="shell", exit_code=0, command=["sh", "-c", cmd],
                    parsed_cmd=[dict(type="read", path=path)], aggregated_output="sensitive")
        events = self.record(dict(type="item_completed", thread_id=SESSION, item=item))
        self.usage.write(events, "session")
        row = dict(events)["skill_read"]
        self.assertEqual((row["tool"], row["plugin"], row["version"]), ("demo", "visual@owned", "1.2"))
        self.assertEqual(self.total()["skill_reads"], 1)
        self.assertIsNone(self.total()["native_activations"])
        self.assertNotIn("sensitive", json.dumps(events))
        self.assertNotIn(path, json.dumps(events))
        item["command"][-1] = "true || " + cmd
        self.assertNotIn("skill_read", dict(self.record(dict(type="item_completed", thread_id=SESSION, item=item))))

    def test_stale_source_and_measured_zero(self):
        self.usage.write([("confirmed", dict(self.event, time=self.end-WEEK-1))], "hook")
        self.assertEqual(self.usage.summary(self.end)["sources"]["hook"]["state"], "stale")
        self.assertIsNone(self.total()["confirmed"])
        self.usage.write([("confirmed", dict(self.event, id=digest("new"), outcome="success"))], "session")
        self.assertEqual(self.total()["failure"], 0)
        self.assertIsNone(self.usage.summary(self.end)["opportunities"])

    def test_duplicate_upgrade_restart_allowlist_and_window(self):
        self.usage.write([("confirmed", self.event)]*2, "hook")
        self.assertEqual(self.total()["unknown"], 1)
        for call, flag in [("direct", False), ("separate", True)]:
            item=dict(type="McpToolCall", id=call, server="probe", tool="read", arguments={"secret":"sensitive"},
                      pluginId="probe@owned", result={"isError":flag,"content":["sensitive"]})
            self.usage.write(self.record(dict(type="item_completed", thread_id=SESSION, item=item)), "session")
        other = ToolUsage(self.home)
        self.assertEqual((self.total(other)["confirmed"], self.total(other)["failure"]), (2,1))
        with closing(other.store.connect()) as db:
            rows = [json.loads(row[0]) for row in db.execute("SELECT payload FROM history_items")]
        self.assertTrue(all(row.keys() == FIELDS for row in rows))
        self.assertEqual(len(rows), self.total()["confirmed"])
        self.assertNotIn("sensitive", json.dumps([rows, other.summary()]))
        for change in ({"command":"private"}, {"tool":"/private/path"}, {"version":"1.2"}):
            with self.assertRaises(ValueError):
                self.usage.write([("confirmed", self.event | change)], "hook")

    def test_only_native_scope_and_typed_activation(self):
        attrs = {"event.name":"codex.skill_invocation", "event.timestamp":iso(self.end), "skill.name":"demo",
                 "skill.plugin_id":"visual@owned", "skill.invocation_type":"explicit", "conversation.id":SESSION,
                 "turn.id":"turn-1", "user.id":"sensitive"}
        record = {"observedTimeUnixNano":"1234", "attributes":[{"key":k,"value":{"stringValue":v}} for k,v in attrs.items()]}
        scope = {"scope":{"name":"codex_otel.log_only"}, "logRecords":[record, record]}
        batch = {"resourceLogs":[{"scopeLogs":[scope]}]}
        self.usage.write(native_activations(batch), "native_skill")
        self.assertEqual(self.total()["native_activations"], 1)
        self.assertIsNone(self.total()["confirmed"])
        self.assertNotIn("sensitive", json.dumps(self.usage.summary()))
        scope["scope"]["name"] = "unrelated"
        self.assertFalse(list(native_activations(batch)))

    def test_project_category_matches_a_real_scheduler_run(self):
        path = self.home/"sqlite/codex-dev.db"
        path.parent.mkdir()
        with closing(sqlite3.connect(path)) as db, db:
            db.executescript("CREATE TABLE automations(id,project_id,kind,plugin_template_id); CREATE TABLE automation_runs(automation_id,thread_id,created_at);")
            db.execute("INSERT INTO automations VALUES('one','project-a','cron','review')")
            db.execute("INSERT INTO automations VALUES('other','project-b','cron',NULL)")
            db.execute("INSERT INTO automation_runs VALUES('other',?,?)", ("00000000-0000-4000-8000-000000000002", self.end-1000))
            db.execute("INSERT INTO automation_runs VALUES('one',?,?)", (SESSION, self.end-1000))
        self.usage.write([("confirmed", self.event)], "session", run=SESSION)
        self.assertEqual(self.usage.summary(self.end)["workflows"],
                         [dict(project="project-a", category="review", opportunities=1, tools={"mcp__probe__read":1})])

    def test_concurrent_first_writers_preserve_separate_calls(self):
        from concurrent.futures import ThreadPoolExecutor
        from threading import Barrier
        barrier = Barrier(8)
        def write(i):
            barrier.wait()
            row = dict(self.event, id=digest("issued", str(i//2)))
            ToolUsage(self.home).write([("confirmed", row)], "hook")
        with ThreadPoolExecutor(max_workers=8) as pool:
            list(pool.map(write, range(8)))
        self.assertEqual(self.total()["confirmed"], 4)

    def test_dashboard_collector_commits_before_resuming_cursor(self):
        from local_activity_monitor.server import Dashboard
        home = self.home.resolve()
        path = home / "sessions/2026/12/08" / ("rollout-2026-12-08T00-00-00-" + SESSION + ".jsonl")
        path.parent.mkdir(parents=True)
        records = [{"type":"session_meta","payload":{"id":SESSION}},
                   {"type":"event_msg","payload":{"type":"item_completed","thread_id":SESSION,
                    "item":{"type":"McpToolCall","id":"one","server":"probe","tool":"read","result":{"isError":True}}}}]
        path.write_text("".join(json.dumps(dict(timestamp=iso(self.end), **row))+"\n" for row in records))
        for _ in range(2):
            dashboard = Dashboard(home, codex=True, tool_usage=True)
            dashboard.codex.refresh()
            self.assertEqual(self.total(dashboard.tool_usage)["failure"], 1)

    def test_interval_boundaries_and_shared_retention(self):
        from local_activity_monitor.activity_history import ActivityHistory
        history = ActivityHistory(self.home/"monitoring/activity-history.json")
        history.retention_days = 0
        history.update([], [], [])
        rows = [dict(self.event, time=stamp, id=digest(str(i))) for i, stamp in enumerate(
            (self.end-WEEK-1, self.end-WEEK, self.end, self.end+1))]
        self.usage.write([("confirmed", row) for row in rows], "hook")
        self.assertEqual(self.usage.summary(self.end)["retained_confirmed"], 2)
        with closing(self.usage.store.connect()) as db:
            self.assertEqual(db.execute("SELECT count(*) FROM history_items WHERE namespace='tool_usage'").fetchone()[0], 4)
        history.store.prune(1)
        self.assertEqual(self.usage.summary(self.end)["retained_confirmed"], 1)
