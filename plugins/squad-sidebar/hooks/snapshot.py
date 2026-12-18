#!/usr/bin/env python3
"""Prints one JSON snapshot of the newest workflow run and of the current git branch.

Runs with the session's working directory as cwd. Settings (all optional):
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
    started, results, order = {}, set(), []
    with open(path, encoding="utf-8") as handle:
        for line in handle:
            try:
                entry = json.loads(line)
            except ValueError:
                continue
            key = entry.get("key")
            if entry.get("type") == "started":
                started[key] = (entry.get("label", "?"), entry.get("phase", "?"))
                order.append(key)
            elif entry.get("type") == "result":
                results.add(key)
    return started, results, order


def main():
    out = {"lang": language(), "run": "", "isRunning": False, "phases": [],
           "agentsDone": 0, "agentsRunning": 0, "branch": "", "commits": [], "changed": 0}
    files = []
    for directory in config_dirs():
        files += glob.glob(os.path.join(directory, "projects", "**", "subagents",
                                        "workflows", "*", "journal.jsonl"), recursive=True)
    # Only the current session's runs: the journal sits under <session id>/subagents/...
    session = os.environ.get("SQUAD_PANEL_SESSION")
    if session:
        files = [f for f in files if os.path.basename(f.split(os.sep + "subagents" + os.sep)[0]) == session]
    if files:
        path = max(files, key=os.path.getmtime)
        out["run"] = os.path.basename(os.path.dirname(path))
        started, results, order = read_journal(path)
        by_phase = {}
        for key in order:
            label, phase = started[key]
            by_phase.setdefault(phase, []).append({"label": label, "done": key in results})
        is_squad = any(name in by_phase for name in SQUAD_PHASES)
        names = list(SQUAD_PHASES) if is_squad else []
        names += [name for name in by_phase if name not in names]
        for name in names:
            agents = by_phase.get(name, [])
            if not agents:
                state = "pending"
            elif all(agent["done"] for agent in agents):
                state = "done"
            else:
                state = "running"
            out["phases"].append({"name": name, "state": state, "agents": agents})
        out["agentsDone"] = len(results)
        out["agentsRunning"] = len(started) - len(results)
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
