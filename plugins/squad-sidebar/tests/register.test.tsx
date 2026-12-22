import type { Engine } from 'claude-code/testing'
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
  on('tool.register', () => ({ value: { tool: 'mcp__squad-sidebar__todo' } }))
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

const PANE = {
  plugin: 'squad-sidebar',
  component: 'Pane',
  requestId: 'squad-sidebar',
  props: {
    title: 'Session',
    isFocused: false,
    bodyColumns: 40,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 20 },
    view: {},
  },
} as const

const TOOL = 'mcp__squad-sidebar__todo'

// The engine takes only text as the result of a registered tool.
const call = async ($: Engine, input: object): Promise<string> => {
  const answer = (await $.tool.call({ tool: TOOL, ...input } as never)) as { result?: unknown; deny?: string }
  if (answer.deny !== undefined) return answer.deny
  expect(typeof answer.result).toBe('string')
  return String(answer.result)
}

test('the model fills the ToDo tab and a press ticks an item, on every surface', async $ => {
  await $.tool.call({
    tool: TOOL,
    action: 'add',
    items: [{ text: 'Check the menu', group: 'Validate' }, { text: 'Ask for a test user', group: 'Ask' }],
  } as never)

  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    // no workflow and a list: the ToDo tab is the one shown
    expect(await ui.find({ type: 'Text', text: /Validate/ })).toBeDefined()
    expect((await ui.find({ key: 'todo-1' }))?.text).toMatch(/☐ Check the menu/)
    await ui.press({ key: 'todo-1' })
    expect((await ui.find({ key: 'todo-1' }))?.text).toMatch(/✔ Check the menu/)
    await ui.press({ key: 'todo-1' })
    expect((await ui.find({ key: 'todo-1' }))?.text).toMatch(/☐ Check the menu/)
    await ui.unmount()
  }
})

test('the tabs switch, and the choice holds', async $ => {
  await $.tool.call({ tool: TOOL, action: 'add', items: [{ text: 'One' }] } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 'tab-workflow' })
  expect(await ui.find({ key: 'todo-1' })).toBeUndefined()
  await ui.press({ key: 'tab-todo' })
  expect(await ui.find({ key: 'todo-1' })).toBeDefined()
  await ui.unmount()
})

test('update and remove go by id, list shows what the person ticked', async $ => {
  await call($, { action: 'add', items: [{ text: 'One' }, { text: 'Two' }] })
  await call($, { action: 'update', items: [{ id: 2, status: 'doing' }] })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 'todo-1' })
  await ui.unmount()

  const listed = await call($, { action: 'list' })
  expect(listed).toMatch(/"One","group":"","status":"done"/)
  expect(listed).toMatch(/"Two","group":"","status":"doing"/)

  const left = await call($, { action: 'remove', items: [{ id: 1 }] })
  expect(left).not.toMatch(/"One"/)
})

test('a call that makes no sense is refused and changes nothing', async $ => {
  await call($, { action: 'add', items: [{ text: 'One' }] })
  expect(await call($, { action: 'update', items: [{ id: 9, status: 'done' }] })).toMatch(/no item with id 9/)
  expect(await call($, { action: 'add', items: [{ group: 'x' }] })).toMatch(/needs a text/)
  expect(await call($, { action: 'list' })).toMatch(/"One","group":"","status":"pending"/)
})

const ROWS = ['ToolUse', 'ToolResult'] as const

const row = (component: (typeof ROWS)[number], extra: object = {}) =>
  ({
    plugin: 'squad-sidebar',
    component,
    requestId: 'call-1',
    surface: 'terminal',
    props: {
      tool_use_id: 'call-1',
      tool: TOOL,
      input: { action: 'list' },
      output: '[]',
      isRunning: false,
      isErrored: false,
      isInterrupted: false,
      ...extra,
    },
  }) as const

// what Claude Code would draw beneath the plugin
const drawn = (on: Parameters<Parameters<typeof test>[1]>[1]) =>
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine row</Text>
  })

test('the tool rows are hidden, except on error or expanded', async ($, on) => {
  drawn(on)
  for (const component of ROWS) {
    const hidden = await $.ui.mount(row(component) as never)
    expect(await hidden.find({ text: /engine row/ })).toBeUndefined()
    await hidden.unmount()
    for (const extra of [{ isErrored: true }, { isExpanded: true }]) {
      const shown = await $.ui.mount(row(component, extra) as never)
      expect(await shown.find({ text: /engine row/ })).toBeDefined()
      await shown.unmount()
    }
  }
})

test('show_tool_calls keeps the rows', { options: { show_tool_calls: true } }, async ($, on) => {
  drawn(on)
  for (const component of ROWS) {
    const shown = await $.ui.mount(row(component) as never)
    expect(await shown.find({ text: /engine row/ })).toBeDefined()
    await shown.unmount()
  }
})
