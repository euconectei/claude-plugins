import type { Todo } from '../types'

export const MAX_ITEMS = 100
export const MAX_TEXT = 300

const STATUSES = ['pending', 'doing', 'done'] as const

export const TOOL_SPEC = {
  name: 'todo',
  title: 'Session to-do',
  isDeferred: false as const,
  description:
    "The to-do list of this session, shown to the person in the ToDo tab of the side pane. " +
    'Use it for what is left to do in this conversation: steps for you, things the person must ' +
    'check or decide, things to ask someone else. The person can tick items in the pane, so call ' +
    '`list` before you report on the list. `add` appends items (text, optional group and status); ' +
    '`update` changes the items named by id; `remove` deletes the items named by id. Give related ' +
    'items the same short group, in the language of the conversation. Every call answers with the ' +
    'whole list. Do not put secrets in it: it is kept in the session transcript.',
  inputSchema: {
    type: 'object',
    properties: {
      action: { type: 'string', enum: ['list', 'add', 'update', 'remove'] },
      items: {
        type: 'array',
        maxItems: MAX_ITEMS,
        items: {
          type: 'object',
          properties: {
            id: { type: 'integer', description: 'Needed by update and remove' },
            text: { type: 'string', maxLength: MAX_TEXT },
            group: { type: 'string', maxLength: 60 },
            status: { type: 'string', enum: [...STATUSES] },
          },
        },
      },
    },
    required: ['action'],
  },
}

type Change = { id?: number; text?: string; group?: string; status?: Todo['status'] }

const line = (value: unknown, max: number): string | undefined => {
  if (typeof value !== 'string') return undefined
  const clean = value.replace(/\s+/g, ' ').trim().slice(0, max)
  return clean === '' ? undefined : clean
}

function parse(raw: unknown): Change[] {
  if (!Array.isArray(raw)) return []
  return raw.map(one => {
    const item = (one ?? {}) as Record<string, unknown>
    const change: Change = {}
    if (typeof item.id === 'number') change.id = item.id
    const text = line(item.text, MAX_TEXT)
    if (text) change.text = text
    // an empty group is an answer: it takes the item out of its group
    if (typeof item.group === 'string') change.group = line(item.group, 60) ?? ''
    const status = STATUSES.find(known => known === item.status)
    if (status) change.status = status
    return change
  })
}

/** The list after the model's call; throws, naming the reason, when the call makes no sense. */
export function applyCall(list: Todo[], action: unknown, rawItems: unknown): Todo[] {
  if (action === 'list') return list
  const changes = parse(rawItems)
  if (changes.length === 0) throw new Error('items is empty')

  if (action === 'add') {
    if (list.length + changes.length > MAX_ITEMS) throw new Error(`the list holds at most ${MAX_ITEMS} items`)
    let id = list.reduce((max, one) => Math.max(max, one.id), 0)
    return [
      ...list,
      ...changes.map(change => {
        if (!change.text) throw new Error('every added item needs a text')
        id += 1
        return { id, text: change.text, group: change.group ?? '', status: change.status ?? 'pending' }
      }),
    ]
  }

  for (const change of changes) {
    if (!list.some(one => one.id === change.id)) throw new Error(`no item with id ${change.id}`)
  }
  if (action === 'remove') return list.filter(one => !changes.some(change => change.id === one.id))
  if (action === 'update') {
    return list.map(one => {
      const change = changes.find(candidate => candidate.id === one.id)
      return change ? { ...one, ...change, id: one.id } : one
    })
  }
  throw new Error('action must be list, add, update or remove')
}

/** A press: anything open becomes done, and done goes back to pending. */
export const toggle = (list: Todo[], id: number): Todo[] =>
  list.map(one => (one.id === id ? { ...one, status: one.status === 'done' ? 'pending' : 'done' } : one))

/** Groups in the order they first appear; inside each, done items last. */
export function grouped(list: Todo[]): { group: string; items: Todo[] }[] {
  const groups = [...new Set(list.map(one => one.group))]
  return groups.map(group => {
    const items = list.filter(one => one.group === group)
    return {
      group,
      items: [...items.filter(one => one.status !== 'done'), ...items.filter(one => one.status === 'done')],
    }
  })
}
