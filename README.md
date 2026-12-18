# claude-plugins

Claude Code plugins by [euconectei](https://github.com/euconectei). This repository is a plugin marketplace named `euconectei`.

## Install

Add the marketplace once, then install what you want, from a shell:

```
claude plugin marketplace add euconectei/claude-plugins
claude plugin install <plugin>@euconectei
```

Or, at the prompt of a terminal session, in one line:

```
/plugin install <plugin> --marketplace euconectei/claude-plugins
```

## Plugins

| Plugin | What it does |
|---|---|
| [`squad-sidebar`](plugins/squad-sidebar) | Side pane with the progress of a multi-agent workflow run: done, running and pending phases, the agents running now, and the commits of the current branch. Follows your active theme. |

## License

MIT, per plugin (see each plugin's `LICENSE`).
