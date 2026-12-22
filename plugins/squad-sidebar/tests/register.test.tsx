import { expect, mock, test } from 'claude-code/testing'

const EMPTY = {
  lang: 'en',
  run: '',
  isRunning: false,
  phases: [],
  agentsDone: 0,
  agentsRunning: 0,
  agentsStopped: 0,
  branch: '',
  commits: [],
  changed: 0,
}

test('each refresh follows the session id of the moment, as after /clear', async ($, on) => {
  let session = 'first'
  const seen: (string | undefined)[] = []
  on('command.register', () => ({ value: { command: 'squad-sidebar' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.id', () => ({ value: session }))
  on('process.run', (_, e) => {
    seen.push(e.init?.env?.SQUAD_PANEL_SESSION)
    return { value: { code: 0, stdout: JSON.stringify(EMPTY), stderr: '' } }
  })
  const clock = mock.clock(on)

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await clock.advance(3000)
  session = 'second'
  await clock.advance(3000)

  expect(seen.at(-1)).toBe('second')
})
