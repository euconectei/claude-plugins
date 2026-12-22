# squad-sidebar

A side pane for Claude Code that shows the progress of a multi-agent workflow run next to the chat: each phase as done (✔), running (▶), interrupted (✘) or pending (·), the agents running now, and the commits and changed files of the current git branch. It refreshes every 3 seconds, reads only local files, and draws with the colors of your active theme, on the chat's own background.

It works with any workflow: the phases and their order come from the `meta.phases` of the script that was launched, so nothing is tied to a particular plugin. If the script cannot be found, phases are listed as they start.

Painel lateral para o Claude Code com o andamento de uma execução de workflow com vários agentes (qualquer workflow, como o da squad): etapas concluídas, em andamento, interrompidas e pendentes, os agentes rodando e os commits do branch atual. Textos em português ou inglês, conforme o idioma do sistema.

The pane has two tabs. **ToDo** lists what is left to do in the session, in groups: ask Claude to list it, and it fills the tab through the `todo` tool the plugin adds. Click an item to tick it or untick it. The list stays with the conversation (a resume brings it back, `/clear` empties it).

O painel tem duas abas. **ToDo** lista o que falta fazer na sessão, em grupos: peça ao Claude para listar. Clique num item para marcar ou desmarcar.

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

**Show to-do tool calls** (`show_tool_calls`, off by default): the calls Claude makes to fill the ToDo tab are hidden in the chat. Turn it on in `/config` to see them. A failed call, and the expanded view (ctrl+o), show them either way.

Por padrão as chamadas da ferramenta `todo` não aparecem no chat; ligue a opção em `/config` para vê-las.

Environment variables, all optional:

| Variable | What it does | Default |
|---|---|---|
| `SQUAD_PANEL_REPO` | Repository whose branch is shown | the git root of the session's folder |
| `SQUAD_PANEL_BASE` | Base branch for the commit list | the remote's default branch, else `main` or `master` |
| `SQUAD_PANEL_LANG` | `pt` or `en` | from `LANG` |
| `CLAUDE_CONFIG_DIR` | Which Claude profile to look in | every `~/.claude*` profile |

## What it reads

Only the current session's runs: a session with none shows none. The newest `journal.jsonl` of a workflow run of that session (`projects/**/subagents/workflows/*/journal.jsonl`), its run status file (`<session>/workflows/<run>.json`, written when a run ends), the session transcript (`<session>.jsonl`, only to find the path of the script that was launched), that script, and `git` in the repository above. It sends nothing anywhere and changes none of them. The to-do list is kept in the session transcript, so do not put secrets in it.

## License

MIT
