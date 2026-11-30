import { expect, test } from 'claude-code/testing'

import { ON, PANE } from '../support/cockpit'
import { programs } from '../support/programs'
import { use } from '../support/docked'
import type { Engine, On } from '../support/engine'
import { fallbackEngine, groupOf, rowsOf } from '../support/fallback'
import { respond } from '../support/respond'

// The step stamps, the step log and the details are kept in `$.state` in chunks (hooks/shared/chunks.ts), so a tool
// call writes only what it changed. These tests read them back as a module does when a session starts in it again (a
// reload, a /clear: every held value is read again from `$.state`), and carry over a session whose values were written
// whole, as they were before the chunks.
const LONG = { ...ON, timeoutMs: 60_000 }
// Three chunks of 20, and part of a fourth.
const CALLS = 65

type Stored = { shape: string; value: unknown }
// `sets`: every value as last written, by key and id; `order`: every key written, in order.
type Seen = { sets: Map<string, Stored>; history: Map<string, unknown>; order: string[] }

/** Call `i`: a shell step, an edit, a read, then a failing shell step, in turn. */
function toolOf(i: number): { tool: string; input: Record<string, unknown> } {
  switch (i % 4) {
    case 0:
      return { tool: 'Bash', input: { command: `echo ${i}` } }
    case 1:
      return { tool: 'Edit', input: { file_path: `src/f${i % 7}.ts`, old_string: 'a', new_string: 'a\nb' } }
    case 2:
      return { tool: 'Read', input: { file_path: `src/f${i % 7}.ts` } }
    default:
      return { tool: 'Bash', input: { command: 'ls /nope' } }
  }
}

/** The engine, the pane docked, the store in a map, and every value ghostframe writes to `$.state` by its key and id. */
function engine(on: On, seen: Seen): { now: number } {
  const clock = { now: new Date(2026, 10, 21, 10, 0, 0).getTime() }
  fallbackEngine(on, clock, true)
  on('session.id', () => ({ value: 'chunks' }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.messages', () => ({ value: [] }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('ui.log', () => ({ value: undefined }))
  programs(on)
  // Git answers only what a quiet commit asks (`git log -1`): the commit it made.
  on('process.run', (_, e) => {
    const argv = (e as { argv?: readonly string[] }).argv ?? []

    return {
      value: argv[1] === 'log' ? { exitCode: 0, stdout: 'abc1234\tFix the width\n', stderr: '' } : { exitCode: 128, stdout: '', stderr: 'not a git repository' }
    } as never
  })
  on('store.keys', () => ({ value: [...seen.history.keys()] }))
  on('store.get', (_, e) => ({ value: seen.history.get(e.key) as never }))
  on('store.set', (_, e) => {
    seen.history.set(e.key, JSON.parse(JSON.stringify(e.value)))

    return { value: undefined }
  })
  on('state.set', (_, e, next) => {
    const key = `${e.key}${e.id === undefined ? '' : `#${e.id}`}`

    seen.sets.set(key, JSON.parse(JSON.stringify(e.value)) as Stored)
    seen.order.push(key)

    return next(e)
  })

  return clock
}

const start = ($: Engine) => $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })

/** A turn of `CALLS` calls, left running. */
async function longTurn($: Engine): Promise<void> {
  await $.prompt.submit({ text: 'a long job', wait: false, origin: { kind: 'composer' } })
  await $.turn.start({ text: 'a long job', turnId: 'long' })
  for (let i = 1; i <= CALLS; i++) await call($, i)
}

async function call($: Engine, i: number): Promise<void> {
  const c = { id: `L${i}`, ...toolOf(i) }

  await $.session.append(respond([use(c.id, c.tool, c.input)], `m-${c.id}`))
  await $.tool.call({ tool: c.tool, ...c.input, tool_use_id: c.id } as never)
}

/** The pane's rows, focused on its Steps tab: every step the log holds. */
async function paneRows($: Engine): Promise<string[]> {
  const ui = await $.ui.mount({ ...PANE, props: { ...PANE.props, isFocused: true } })
  await ui.press({ key: 'key-s' })
  await ui.redraw()
  const rows = (await ui.findAll({ type: 'Text' })).filter(t => t.props['wrap'] === 'truncate').map(t => t.text)
  // `s` again: the timeline, as the next draw expects to find it.
  await ui.press({ key: 'key-s' })
  await ui.unmount()

  return rows
}

/** A list kept in chunks, put back together from what was written. */
function joined(seen: Seen, key: string): unknown[] {
  const index = seen.sets.get(`${key}Index`)?.value as { base: number; length: number } | null | undefined

  if (index === null || index === undefined) return []
  const first = Math.floor(index.base / 20)
  const last = Math.floor((index.base + index.length - 1) / 20)

  return Array.from(
    { length: index.length === 0 ? 0 : last - first + 1 },
    (_, k) => (seen.sets.get(`${key}Chunk#${first + k}`)?.value as unknown[]) ?? []
  ).flat()
}

/** The turn's kept steps, once it ended: how many `/steps 1 all` counts. */
async function keptSteps($: Engine): Promise<number> {
  await $.turn.complete({ answer: 'done', durationMs: 60_000, isAborted: false, turnId: 'long', reason: 'answer' })
  const all =
    ((await $.command.run({ command: 'steps', args: '1 all', presentation: { columns: 127, rows: 50, isFullscreen: true } } as never)) as { text?: string })
      .text ?? ''

  // It prints the first 20, then `… n more`.
  const more = Number(/… (\d+) more/.exec(all)?.[1] ?? 0)

  return all.split('\n').filter(l => /echo \d+|ls \/nope|src\/f\d\.ts/.test(l)).length + more
}

test('a session started again in the loaded module reads its steps, step log and details back from their chunks', LONG, async ($, on) => {
  const seen: Seen = { sets: new Map(), history: new Map(), order: [] }
  engine(on, seen)
  await start($)
  await (await $.ui.mount(PANE)).unmount()
  await longTurn($)
  const before = await paneRows($)

  // Written in chunks: every call's stamp, step and detail is in them, in order.
  expect(joined(seen, 'steps').map(s => (s as { id: string }).id)).toEqual(Array.from({ length: CALLS }, (_, i) => `L${i + 1}`))
  expect(joined(seen, 'logSteps')).toHaveLength(CALLS)
  expect(joined(seen, 'details')).toHaveLength(CALLS)

  // Every held value is read again from `$.state`: the pane draws the same steps, and the turn keeps all of them.
  await start($)
  expect(await paneRows($)).toEqual(before)
  expect(await keptSteps($)).toBe(CALLS)
})

test('the turn before`s steps are read back from their own chunks: its commit row still names the commit', LONG, async ($, on) => {
  const seen: Seen = { sets: new Map(), history: new Map(), order: [] }
  engine(on, seen)
  await start($)
  await (await $.ui.mount(PANE)).unmount()
  await longTurn($)
  // A quiet commit prints no `[branch sha]` line: its step names the commit Git gives, and its row draws `↗` from it.
  const commit = { id: 'C1', tool: 'Bash', input: { command: 'git commit -qm "Fix the width"' } }
  await $.session.append(respond([use(commit.id, commit.tool, commit.input)], 'm-C1'))
  await $.tool.call({ tool: commit.tool, ...commit.input, tool_use_id: commit.id } as never)
  await $.turn.complete({ answer: 'done', durationMs: 60_000, isAborted: false, turnId: 'long', reason: 'answer' })
  // The next turn, before its first step: turn 1's rows draw from the step log's turn before.
  await $.prompt.submit({ text: 'next', wait: false, origin: { kind: 'composer' } })
  await $.turn.start({ text: 'next', turnId: 'next' })
  const before = await rowsOf($, groupOf(commit, 127))

  expect(joined(seen, 'prevSteps')).toHaveLength(CALLS + 1)
  expect(before).toContainEqual(expect.stringMatching(/↗ .*abc1234/))
  await start($)
  expect(await rowsOf($, groupOf(commit, 127))).toEqual(before)
})

test('a session whose steps, step log and details were written whole is read, then written in chunks at its next call', LONG, async ($, on) => {
  const seen: Seen = { sets: new Map(), history: new Map(), order: [] }
  let isWhole = false
  // The values as code before the chunks wrote them: each list whole, under its own key and old shape.
  const whole = new Map<string, Stored>()
  on('state.get', async (_, e, next) => {
    if (!isWhole) return next(e)
    if (whole.has(e.key)) return { value: { value: whole.get(e.key), version: 7 } }
    // The chunks and their indexes were never written.
    if (/Index$|Chunk$/.test(e.key)) return { value: { version: 0 } } as never

    return next(e)
  })
  engine(on, seen)
  await start($)
  await (await $.ui.mount(PANE)).unmount()
  await longTurn($)
  const before = await paneRows($)
  const rest = seen.sets.get('stepLog')?.value as { prev: { steps: unknown[] } | null }

  whole.set('steps', { shape: 'steps-1', value: joined(seen, 'steps') })
  whole.set('details', { shape: 'details-1', value: joined(seen, 'details') })
  whole.set('stepLog', {
    shape: 'stepLog-4',
    value: { ...rest, steps: joined(seen, 'logSteps'), prev: rest.prev === null ? null : { ...rest.prev, steps: joined(seen, 'prevSteps') } }
  })
  isWhole = true
  seen.sets.clear()

  // Read whole: the pane draws the same steps.
  await start($)
  expect(await paneRows($)).toEqual(before)

  // The first write of each list writes it in chunks, all of it (the session's start already changes the step log),
  // the step log's other fields under its new shape, and clears the lists written whole.
  await call($, CALLS + 1)
  expect(seen.sets.get('steps')).toEqual({ shape: 'steps-1', value: [] })
  expect(seen.sets.get('details')).toEqual({ shape: 'details-1', value: [] })
  expect(seen.sets.get('stepLog')?.shape).toBe('stepLog-5')
  expect([joined(seen, 'steps').length, joined(seen, 'logSteps').length, joined(seen, 'details').length]).toEqual([CALLS + 1, CALLS + 1, CALLS + 1])
  isWhole = false
  expect(await keptSteps($)).toBe(CALLS + 1)
})

test('a write that stopped between its sets is read as started again, and the next call writes every chunk', LONG, async ($, on) => {
  const seen: Seen = { sets: new Map(), history: new Map(), order: [] }
  let isTorn = false
  // An index that names more items than its chunks hold: the chunks were set, the index was not.
  on('state.get', async (_, e, next) => {
    const got = (await next(e)) as { value?: { value?: Stored } }
    const stored = got.value?.value

    if (!isTorn || !/^(stepsIndex|logStepsIndex|detailsIndex)$/.test(e.key) || stored === undefined) return got as never
    const index = stored.value as { base: number; length: number }

    return { value: { ...got.value, value: { ...stored, value: { ...index, length: index.length + 5 } } } } as never
  })
  engine(on, seen)
  await start($)
  await (await $.ui.mount(PANE)).unmount()
  await longTurn($)
  isTorn = true

  // Read again (each list when it is first needed, the stamps at the next call): nothing throws, the pane draws, and
  // the next call works.
  await start($)
  await paneRows($)
  await call($, CALLS + 1)
  isTorn = false

  // That call wrote each list again, every chunk its index names: what is stored reads back as it stands.
  expect(joined(seen, 'steps').map(s => (s as { id: string }).id)).toEqual([`L${CALLS + 1}`])
  expect(joined(seen, 'logSteps')).toHaveLength(1)
  expect(joined(seen, 'details')).toHaveLength(1)
})

test('an agent`s detail at the front of the details leaves each later call writing its own chunk, not the list', LONG, async ($, on) => {
  const seen: Seen = { sets: new Map(), history: new Map(), order: [] }
  engine(on, seen)
  on('agent.spawn', (_, e) => ({ model: 'haiku', agentId: `ag-${e.description}` }))
  await start($)
  await (await $.ui.mount(PANE)).unmount()
  await $.prompt.submit({ text: 'a long job', wait: false, origin: { kind: 'composer' } })
  await $.turn.start({ text: 'a long job', turnId: 'long' })
  // An agent's own call first: its detail is the oldest of all.
  await $.tool.call({ tool: 'Agent', description: 'Count', prompt: 'go', run_in_background: true, tool_use_id: 'A0' } as never)
  await $.agent.spawn({
    tool_use_id: 'A0',
    prompt: 'go',
    description: 'Count',
    subagentType: 'general-purpose',
    provider: { plugin: 'engine', tier: 'core' },
    parentModel: 'haiku',
    background: true,
    fork: false
  } as never)
  await $.tool.call({ tool: 'Read', file_path: 'src/a.ts', tool_use_id: 'X1', agentId: 'ag-Count' } as never)
  // Past the cap of 300 of the main loop's details: each call now drops the oldest.
  for (let i = 1; i <= 320; i++) await call($, i)
  seen.order.length = 0
  await call($, 321)

  expect(joined(seen, 'agentDetails')).toHaveLength(1)
  expect(seen.order.filter(k => k.startsWith('agentDetailsChunk'))).toEqual([])
  expect(seen.order.filter(k => k.startsWith('detailsChunk')).length).toBeLessThanOrEqual(2)
})
