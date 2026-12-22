# squad-sidebar

A side pane for Claude Code that shows the progress of a multi-agent workflow run (such as the squad plugin's) next to the chat: each phase as done (✔), running (▶), interrupted (✘) or pending (·), the agents running now, and the commits and changed files of the current git branch. It refreshes every 3 seconds, reads only local files, and draws with the colors of your active theme, on the chat's own background.

Built for the squad plugin's phases (PO, feasibility, security gates, development, QA and so on), but it follows any workflow run: phases it does not know are listed as they start.

Painel lateral para o Claude Code com o andamento de uma execução de workflow com vários agentes (como a squad): etapas concluídas, em andamento, interrompidas e pendentes, os agentes rodando e os commits do branch atual. Textos em português ou inglês, conforme o idioma do sistema.

## Install

At the prompt of a terminal session:

```
/plugin install squad-sidebar --marketplace euconectei/claude-plugins
```

From a shell:

```
claude plugin marketplace add euconectei/claude-plugins
claude plugin install squad-sidebar@euconectei
```

Use it:
- The pane opens by itself when a session starts. `/squad-sidebar` opens it again.
- It needs a wide terminal (about 110 to 144 columns). On a narrower one it waits until the window is wider.
- It needs `python3` and `git` on the PATH.

## Settings

Environment variables, all optional:

| Variable | What it does | Default |
|---|---|---|
| `SQUAD_PANEL_REPO` | Repository whose branch is shown | the git root of the session's folder |
| `SQUAD_PANEL_BASE` | Base branch for the commit list | the remote's default branch, else `main` or `master` |
| `SQUAD_PANEL_LANG` | `pt` or `en` | from `LANG` |
| `CLAUDE_CONFIG_DIR` | Which Claude profile to look in | every `~/.claude*` profile |

## What it reads

Only the current session's runs: a session with none shows none. The newest `journal.jsonl` of a workflow run of that session (`projects/**/subagents/workflows/*/journal.jsonl`), its run status file (`<session>/workflows/<run>.json`, written when a run ends), and `git` in the repository above. It sends nothing anywhere and changes nothing.

## License

MIT
