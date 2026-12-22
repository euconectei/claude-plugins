import json
import os
import subprocess
import sys
import tempfile
import unittest

SCRIPT = os.path.join(os.path.dirname(__file__), "..", "hooks", "snapshot.py")


def started(key, label, phase="Desenvolvimento"):
    return {"type": "started", "key": key, "label": label, "phase": phase}


def result(key):
    return {"type": "result", "key": key}


class SnapshotTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = tmp.name
        self.session = os.path.join(self.home, "projects", "p", "s1")
        self.journal = os.path.join(self.session, "subagents", "workflows", "wf_1", "journal.jsonl")
        self.status = os.path.join(self.session, "workflows", "wf_1.json")

    def write(self, path, text, mtime):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as handle:
            handle.write(text)
        os.utime(path, (mtime, mtime))

    def snapshot(self, entries, ended_at=None, session="s1"):
        self.write(self.journal, "".join(json.dumps(e) + "\n" for e in entries), 1000)
        if ended_at:
            self.write(self.status, '{"status": "completed"}', ended_at)
        env = {**os.environ, "CLAUDE_CONFIG_DIR": self.home,
               "SQUAD_PANEL_REPO": os.path.join(self.home, "no-repo")}
        env.pop("SQUAD_PANEL_SESSION", None)
        if session is not None:
            env["SQUAD_PANEL_SESSION"] = session
        ran = subprocess.run([sys.executable, SCRIPT], env=env, capture_output=True,
                             text=True, check=True)
        return json.loads(ran.stdout)

    def phase(self, snap, name="Desenvolvimento"):
        return next(p for p in snap["phases"] if p["name"] == name)

    def test_live_run_shows_unfinished_agent_as_running(self):
        snap = self.snapshot([started("a", "Dev 1")])
        self.assertEqual(self.phase(snap)["state"], "running")
        self.assertEqual(snap["agentsRunning"], 1)
        self.assertTrue(snap["isRunning"])

    def test_ended_run_marks_unfinished_agent_as_stopped(self):
        snap = self.snapshot([started("a", "Dev 1"), started("b", "Dev 2"), result("b")], ended_at=2000)
        phase = self.phase(snap)
        self.assertEqual(phase["state"], "stopped")
        self.assertEqual([a.get("stopped", False) for a in phase["agents"]], [True, False])
        self.assertEqual(snap["agentsRunning"], 0)
        self.assertEqual(snap["agentsStopped"], 1)
        self.assertFalse(snap["isRunning"])

    def test_resumed_run_with_older_status_file_is_still_running(self):
        snap = self.snapshot([started("a", "Dev 1")], ended_at=500)
        self.assertTrue(snap["isRunning"])

    def test_restart_with_same_key_is_listed_once(self):
        snap = self.snapshot([started("a", "Dev 1"), started("a", "Dev 1"), result("a")])
        self.assertEqual(self.phase(snap)["agents"], [{"label": "Dev 1", "done": True}])
        self.assertEqual((snap["agentsDone"], snap["agentsRunning"]), (1, 0))

    def test_restart_with_new_key_replaces_the_unfinished_agent(self):
        snap = self.snapshot([started("a", "QA"), started("b", "QA")])
        self.assertEqual(self.phase(snap)["agents"], [{"label": "QA", "done": False}])
        self.assertEqual(snap["agentsRunning"], 1)

    def test_finished_agent_is_kept_when_its_label_runs_again(self):
        snap = self.snapshot([started("a", "QA"), result("a"), started("b", "QA")])
        self.assertEqual([a["done"] for a in self.phase(snap)["agents"]], [True, False])

    def script(self, *titles, name="flow"):
        path = os.path.join(self.home, "scripts", "flow.js")
        phases = ",\n".join("    { title: '%s', detail: 'has ] and } inside' }" % t for t in titles)
        self.write(path, "export const meta = {\n  name: '%s',\n  phases: [\n%s,\n  ],\n}\n"
                         "const other = { title: 'not a phase' }\n" % (name, phases), 900)
        return path

    def launch(self, script, run="wf_1"):
        text = "Transcript dir: /x/subagents/workflows/%s\nScript file: %s\n(Edit this file)" % (run, script)
        entry = {"message": {"content": [{"type": "tool_result", "content": text}]}}
        self.write(self.session + ".jsonl", json.dumps(entry) + "\n", 900)

    def states(self, snap):
        return [(p["name"], p["state"]) for p in snap["phases"]]

    def test_phases_come_from_the_launched_script_in_its_order(self):
        self.launch(self.script("Plan", "Build", "Ship"))
        snap = self.snapshot([started("a", "A", "Build")])
        self.assertEqual(self.states(snap), [("Plan", "pending"), ("Build", "running"), ("Ship", "pending")])
        self.assertEqual(snap["run"], "flow")

    def test_phase_missing_from_the_script_is_listed_last(self):
        self.launch(self.script("Plan"))
        snap = self.snapshot([started("a", "A", "Extra")])
        self.assertEqual([p["name"] for p in snap["phases"]], ["Plan", "Extra"])

    def test_script_of_another_run_is_ignored(self):
        self.launch(self.script("Plan"), run="wf_2")
        snap = self.snapshot([started("a", "A", "Build")])
        self.assertEqual(self.states(snap), [("Build", "running")])
        self.assertEqual(snap["run"], "wf_1")

    def test_status_file_gives_the_phases_when_the_script_is_gone(self):
        self.launch(os.path.join(self.home, "gone.js"))
        status = {"workflowName": "flow", "phases": [{"title": "Plan"}, {"title": "Build"}]}
        self.write(self.status, json.dumps(status), 2000)
        snap = self.snapshot([started("a", "A", "Plan"), result("a")])
        self.assertEqual(self.states(snap), [("Plan", "done"), ("Build", "pending")])
        self.assertEqual(snap["run"], "flow")

    def test_run_of_another_session_is_never_shown(self):
        for session in ("s2", "", None):
            with self.subTest(session=session):
                snap = self.snapshot([started("a", "Dev 1")], session=session)
                self.assertEqual((snap["run"], snap["phases"], snap["agentsRunning"]), ("", [], 0))


if __name__ == "__main__":
    unittest.main()
