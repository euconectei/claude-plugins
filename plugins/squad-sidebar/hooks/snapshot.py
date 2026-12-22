#!/usr/bin/env python3
"""Prints one JSON snapshot of the session's newest workflow run and of the current git branch.

Runs with the session's working directory as cwd. SQUAD_PANEL_SESSION, set by the
plugin, is the session whose runs are shown. Settings (all optional):
  SQUAD_PANEL_REPO   repository to show (default: the git root of the cwd)
  SQUAD_PANEL_BASE   base branch for the commit list (default: origin's default, else main/master)
  SQUAD_PANEL_LANG   "pt" or "en" (default: from LANG)
"""
import glob, json, os, subprocess, sys

SQUAD_PHASES = [
    "PO", "Viabilidade", "Segurança: Gate 1", "Desenvolvimento", "Validação técnica",
    "QA", "Segurança: Gate 2", "Revisão", "Triagem", "Apresentação ao PO",
    "Avaliação", "Retrospectiva",
]


def config_dirs():
    explicit = os.environ.get("CLAUDE_CONFIG_DIR")
    if explicit:
        return [os.path.expanduser(explicit)]
    home = os.path.expanduser("~")
    found = sorted(glob.glob(os.path.join(home, ".claude*")))
    return [p for p in found if os.path.isdir(os.path.join(p, "projects"))]


def git(repo, *args):
    try:
        return subprocess.run(["git", "-C", repo, *args], capture_output=True,
                              text=True, timeout=5).stdout.strip()
    except Exception:
        return ""


def pick_repo():
    explicit = os.environ.get("SQUAD_PANEL_REPO")
    if explicit:
        return os.path.expanduser(explicit)
    return git(os.getcwd(), "rev-parse", "--show-toplevel")


def pick_base(repo):
    explicit = os.environ.get("SQUAD_PANEL_BASE")
    if explicit:
        return explicit
    head = git(repo, "symbolic-ref", "--short", "refs/remotes/origin/HEAD")
    if head:
        return head.split("/", 1)[-1]
    for name in ("main", "master"):
        if git(repo, "rev-parse", "--verify", "-q", name):
            return name
    return "main"


def language():
    forced = os.environ.get("SQUAD_PANEL_LANG", "").lower()
    if forced in ("pt", "en"):
        return forced
    lang = (os.environ.get("LC_ALL") or os.environ.get("LANG") or "").lower()
    return "pt" if lang.startswith("pt") else "en"


def read_journal(path):
    """Agents of a run in start order, one per attempt that still matters.

    A restart (resume or retry) logs "started" again, with the same key or with a
    new one under the same phase and label: it replaces the earlier attempt.
    """
    agents = {}
    with open(path, encoding="utf-8") as handle:
        for line in handle:
            try:
                entry = json.loads(line)
            except ValueError:
                continue
            key = entry.get("key")
            if entry.get("type") == "started":
                label, phase = entry.get("label", "?"), entry.get("phase", "?")
                for old, agent in list(agents.items()):
                    if old != key and not agent["done"] and (agent["phase"], agent["label"]) == (phase, label):
                        del agents[old]
                agents[key] = {"label": label, "phase": phase, "done": False}
            elif entry.get("type") == "result" and key in agents:
                agents[key]["done"] = True
    return list(agents.values())


def has_ended(journal):
    """The status file is written when a run ends; a resumed run's journal is newer."""
    run_dir = os.path.dirname(journal)
    session = journal.split(os.sep + "subagents" + os.sep)[0]
    status = os.path.join(session, "workflows", os.path.basename(run_dir) + ".json")
    try:
        return os.path.getmtime(status) >= os.path.getmtime(journal)
    except OSError:
        return False


def main():
    out = {"lang": language(), "run": "", "isRunning": False, "phases": [],
           "agentsDone": 0, "agentsRunning": 0, "agentsStopped": 0,
           "branch": "", "commits": [], "changed": 0}
    files = []
    for directory in config_dirs():
        files += glob.glob(os.path.join(directory, "projects", "**", "subagents",
                                        "workflows", "*", "journal.jsonl"), recursive=True)
    # Only the current session's runs, never another's: the journal sits under
    # <session id>/subagents/... Without an id there is nothing to show.
    session = os.environ.get("SQUAD_PANEL_SESSION")
    files = [f for f in files
             if session and os.path.basename(f.split(os.sep + "subagents" + os.sep)[0]) == session]
    if files:
        path = max(files, key=os.path.getmtime)
        out["run"] = os.path.basename(os.path.dirname(path))
        ended = has_ended(path)
        by_phase = {}
        for agent in read_journal(path):
            entry = {"label": agent["label"], "done": agent["done"]}
            if not agent["done"]:
                if ended:
                    entry["stopped"] = True
                    out["agentsStopped"] += 1
                else:
                    out["agentsRunning"] += 1
            else:
                out["agentsDone"] += 1
            by_phase.setdefault(agent["phase"], []).append(entry)
        is_squad = any(name in by_phase for name in SQUAD_PHASES)
        names = list(SQUAD_PHASES) if is_squad else []
        names += [name for name in by_phase if name not in names]
        for name in names:
            agents = by_phase.get(name, [])
            if not agents:
                state = "pending"
            elif all(agent["done"] for agent in agents):
                state = "done"
            elif any(agent.get("stopped") for agent in agents):
                state = "stopped"
            else:
                state = "running"
            out["phases"].append({"name": name, "state": state, "agents": agents})
        out["isRunning"] = out["agentsRunning"] > 0
    repo = pick_repo()
    if repo:
        branch = git(repo, "branch", "--show-current")
        out["branch"] = branch
        base = pick_base(repo)
        if branch and branch != base:
            out["commits"] = [line for line in git(repo, "log", "--oneline", f"{base}..HEAD").splitlines() if line]
        out["changed"] = len([line for line in git(repo, "status", "--short").splitlines() if line])
    json.dump(out, sys.stdout, ensure_ascii=False)


main()
