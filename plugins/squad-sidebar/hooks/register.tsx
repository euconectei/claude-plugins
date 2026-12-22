import { atom, read, update } from 'claude-code'
import type { Register, ThemeKey } from 'claude-code'

import type { Snapshot } from '../types'

const PANE = 'squad-sidebar'
const REFRESH_MS = 3000
// Paints nothing under the body, so the chat's own background (whatever the
// theme) shows through instead of the pane's default surface.
const PANE_OPEN = { id: PANE, title: 'Workflow', backgroundColor: 'transparent' } as const

// Change the tag when the snapshot fields change: it declines what an earlier
// version stored, which outlives a reload.
const snapshot = atom({ plugin: 'squad-sidebar', key: 'snapshot' } as const, null, {
  shape: 'snapshot-3',
})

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
  },
} as const

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'squad-sidebar', description: TEXT.en.command })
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

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    const snap = await read($, snapshot)
    const t = TEXT[snap?.lang ?? 'en']

    if (!snap) return <Text color="inactive">{t.loading}</Text>
    if (snap.error) return <Text color="error">{t.error}: {snap.error}</Text>

    const room = Math.max(6, (e.viewport?.rows ?? 30) - 4)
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
