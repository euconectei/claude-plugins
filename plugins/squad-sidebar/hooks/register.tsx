import { atom, read, update } from 'claude-code'
import type { Register, ThemeKey } from 'claude-code'

import type { Snapshot, Todo } from '../types'
import { applyCall, grouped, TOOL_SPEC, toggle } from './todo'

const PANE = 'squad-sidebar'
const REFRESH_MS = 3000
// Paints nothing under the body, so the chat's own background (whatever the
// theme) shows through instead of the pane's default surface.
const PANE_OPEN = { id: PANE, title: 'Session', backgroundColor: 'transparent' } as const

// Change the tag when the snapshot fields change: it declines what an earlier
// version stored, which outlives a reload.
const snapshot = atom({ plugin: 'squad-sidebar', key: 'snapshot' } as const, null, {
  shape: 'snapshot-3',
})

// Kept with the conversation (`lasts` at each write): a resume brings it back,
// /clear starts without it.
const todos = atom({ plugin: 'squad-sidebar', key: 'todos' } as const, [], { shape: 'todos-1' })
// null until the person picks a tab
const tab = atom({ plugin: 'squad-sidebar', key: 'tab' } as const, null)

const TODO_MARK = { pending: '☐', doing: '▶', done: '✔' } as const
const TODO_TONE: Record<Todo['status'], ThemeKey> = {
  pending: 'text',
  doing: 'warning',
  done: 'inactive',
}

const MARK = { done: '✔', running: '▶', stopped: '✘', pending: '·' } as const

// Every color is a key of the active theme, never a literal, so the pane
// follows whichever theme the person has chosen.
const TONE: Record<keyof typeof MARK, ThemeKey> = {
  done: 'success',
  running: 'warning',
  stopped: 'error',
  pending: 'inactive',
}

const TEXT = {
  pt: {
    command: 'Abre o painel com o andamento do workflow ao lado do chat',
    opened: 'Painel do workflow aberto.',
    loading: 'Lendo o andamento…',
    error: 'Erro',
    none: 'Nenhuma execução encontrada',
    counts: (done: number, running: number) => `${done} concluídos · ${running} rodando`,
    idle: (done: number) => `${done} agentes concluídos · nada rodando`,
    branch: 'Branch',
    noCommits: 'sem commits no branch',
    changed: (n: number) => `${n} arquivo(s) alterado(s)`,
    noTodos: 'Nenhuma tarefa. Peça ao Claude para listar o que falta.',
    left: (open: number, total: number) => `${open} de ${total} em aberto`,
  },
  en: {
    command: 'Open the pane with the workflow run progress beside the chat',
    opened: 'Workflow pane opened.',
    loading: 'Reading progress…',
    error: 'Error',
    none: 'No run found',
    counts: (done: number, running: number) => `${done} done · ${running} running`,
    idle: (done: number) => `${done} agents done · nothing running`,
    branch: 'Branch',
    noCommits: 'no commits on the branch',
    changed: (n: number) => `${n} file(s) changed`,
    noTodos: 'No tasks. Ask Claude to list what is left.',
    left: (open: number, total: number) => `${open} of ${total} open`,
  },
} as const

export const register: Register = (on, options) => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'squad-sidebar', description: TEXT.en.command })
    await $.tool.register(TOOL_SPEC)
    void $.ui.open(PANE_OPEN)

    const refresh = async () => {
      try {
        // read on every refresh: /clear changes the id without a new session.start
        const sessionId = await $.session.id()
        const ran = await $.process.run(
          ['python3', `${$.plugin.root}/hooks/snapshot.py`],
          { timeoutMs: 8000, env: { SQUAD_PANEL_SESSION: sessionId } },
        )
        const fresh: Snapshot = JSON.parse(ran.stdout)
        await update($, snapshot, () => fresh)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        await update($, snapshot, () => ({
          lang: 'en' as const,
          run: '',
          isRunning: false,
          phases: [],
          agentsDone: 0,
          agentsRunning: 0,
          agentsStopped: 0,
          branch: '',
          commits: [],
          changed: 0,
          error: message,
        }))
      }
    }
    void refresh()
    $.clock.every(REFRESH_MS, () => {
      void refresh()
    })

    return next(e)
  })

  on('command.run', { command: 'squad-sidebar' }, async $ => {
    await $.ui.open(PANE_OPEN)
    const snap = await read($, snapshot)

    return { text: TEXT[snap?.lang ?? 'en'].opened }
  })

  // Answered ahead of the permission check: it only changes the pane's own list.
  on('tool.call', { tool: 'mcp__squad-sidebar__todo' }, async ($, e) => {
    const input = e as unknown as { action?: unknown; items?: unknown }
    try {
      const list =
        input.action === 'list'
          ? await read($, todos)
          : await update($, todos, now => applyCall(now, input.action, input.items), {
              lasts: 'transcript',
            })
      // text: the engine refuses an object as a registered tool's result
      return { result: JSON.stringify(list) }
    } catch (error) {
      return { deny: error instanceof Error ? error.message : String(error) }
    }
  })

  // The rows the tool leaves in the chat, hidden unless the option asks for them.
  // A failed call and the expanded view (ctrl+o) still show them.
  if (options.show_tool_calls !== true) {
    for (const component of ['ToolUse', 'ToolResult'] as const) {
      on('ui.render', { component, props: { tool: 'mcp__squad-sidebar__todo' } }, ($, e, next) => {
        if (e.props.isExpanded || e.props.isErrored) return next(e)
        const { Box } = $.ui.resolve(e)
        return <Box />
      })
    }
  }

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Button, Text } = $.ui.resolve(e)
    const snap = await read($, snapshot)
    const t = TEXT[snap?.lang ?? 'en']

    const list = await read($, todos)
    const open = list.filter(one => one.status !== 'done').length
    // until the person picks, a session with tasks and no workflow shows the tasks
    const shown = (await read($, tab)) ?? (list.length > 0 && !snap?.run ? 'todo' : 'workflow')
    const tabs = (
      <Box flexDirection="row" gap={2}>
        <Button key="tab-workflow" hotkey="w" plain dimColor={shown !== 'workflow'}
          label={shown === 'workflow' ? '● Workflow' : '○ Workflow'}
          onPress={() => update($, tab, () => 'workflow' as const)} />
        <Button key="tab-todo" hotkey="t" plain dimColor={shown !== 'todo'}
          label={`${shown === 'todo' ? '●' : '○'} ToDo (${open})`}
          onPress={() => update($, tab, () => 'todo' as const)} />
      </Box>
    )

    if (shown === 'todo') {
      return (
        <Box flexDirection="column">
          {tabs}
          <Text color="subtle">{list.length > 0 ? t.left(open, list.length) : t.noTodos}</Text>
          {grouped(list).map(({ group, items }) => (
            <Box flexDirection="column" marginTop={1}>
              {group !== '' && <Text bold color="claude">{group}</Text>}
              {items.map(item => (
                <Button key={`todo-${item.id}`} plain label={item.text}
                  onPress={() => update($, todos, now => toggle(now, item.id), { lasts: 'transcript' })}>
                  <Text color={TODO_TONE[item.status]} strikethrough={item.status === 'done'}>
                    {TODO_MARK[item.status]} {item.text}
                  </Text>
                </Button>
              ))}
            </Box>
          ))}
        </Box>
      )
    }

    if (!snap) return <Box flexDirection="column">{tabs}<Text color="inactive">{t.loading}</Text></Box>
    if (snap.error) return <Box flexDirection="column">{tabs}<Text color="error">{t.error}: {snap.error}</Text></Box>

    const room = Math.max(6, (e.viewport?.rows ?? 30) - 5)
    const lines: { text: string; color: ThemeKey }[] = []
    for (const phase of snap.phases) {
      lines.push({
        text: `${MARK[phase.state]} ${phase.name}`,
        color: TONE[phase.state],
      })
      // agents only for a phase in progress or interrupted, to keep the pane short
      if (phase.state === 'running' || phase.state === 'stopped') {
        for (const agent of phase.agents) {
          const state = agent.done ? 'done' : agent.stopped ? 'stopped' : 'running'
          lines.push({ text: `    ${MARK[state]} ${agent.label}`, color: TONE[state] })
        }
      }
    }

    return (
      <Box flexDirection="column">
        {tabs}
        <Text bold color="text">{snap.run || t.none}</Text>
        <Text color="subtle">
          {snap.isRunning
            ? t.counts(snap.agentsDone, snap.agentsRunning)
            : snap.agentsDone > 0
              ? t.idle(snap.agentsDone)
              : ''}
        </Text>
        <Text> </Text>
        {lines.slice(0, room).map(line => (
          <Text color={line.color}>{line.text}</Text>
        ))}
        <Text> </Text>
        {snap.branch !== '' && <Text bold color="claude">{t.branch} {snap.branch}</Text>}
        {snap.commits.slice(0, 8).map(commit => (
          <Text color="success">  {commit.slice(0, 60)}</Text>
        ))}
        {snap.branch !== '' && snap.commits.length === 0 && (
          <Text color="inactive">  {t.noCommits}</Text>
        )}
        {snap.branch !== '' && <Text color="subtle">  {t.changed(snap.changed)}</Text>}
      </Box>
    )
  })
}
