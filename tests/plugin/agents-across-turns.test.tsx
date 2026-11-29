import { expect, test } from 'claude-code/testing'

import { holdTimers } from '../support/clock'
import { ON, PANE, T0 } from '../support/cockpit'
import { text, use } from '../support/docked'
import type { Engine, On } from '../support/engine'
import { answerSessionEnd } from '../support/history'
import { respond } from '../support/respond'

// A background agent outlives the turn that launched it (8.9, 8.2, 7.12). Seen live: the website session's fix wave
// was launched with no `run_in_background`, the engine ran it in the background anyway (its call returned
// `async_launched`, its spawn said `background: false`), and at the next typed prompt the pane dropped it: AGENTS 0,
// nothing in the head, while Claude Code's footer said `← 1 agent`.
const ASYNC = { result: { status: 'async_launched', agentId: 'x', description: 'x' }, text: 'launched' }

function engine(on: On, clock: { now: number }) {
  const store = new Map<string, unknown>()
  answerSessionEnd(on)
  on('clock.now', () => ({ value: clock.now }))
  holdTimers(on)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.close', () => ({ value: undefined }))
  on('ui.panes', () => ({ value: [{ id: 'cockpit', title: 'cockpit', isShown: true, isFocused: false, isPlaced: true }] }))
  on('session.id', () => ({ value: 's1' }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.messages', () => ({ value: [] }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('store.keys', () => ({ value: [...store.keys()] }))
  on('store.get', (_, e) => ({ value: store.get(e.key) as never }))
  on('store.set', (_, e) => {
    store.set(e.key, JSON.parse(JSON.stringify(e.value)))

    return { value: undefined }
  })
  on('store.delete', (_, e) => {
    store.delete(e.key)

    return { value: undefined }
  })
  on('ui.log', () => ({ value: undefined }))
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('tool.call', (_, e) => (e.tool === 'Agent' ? ASYNC : { result: { stdout: 'ok', stderr: '' }, text: 'ok' }) as never)
  on('agent.spawn', (_, e) => ({ model: 'haiku', agentId: `ag-${e.description}` }))
  on('agent.report', (_, e) => ({ text: e.text }))
  on('agent.list', () => ({ value: [{ id: 'ag-Fix wave', taskStatus: 'running' }] as never }))
  on('ui.render', ($, e) => $.ui.resolve(e).Text({ children: 'engine' }))
}

/** A typed turn: one shell step, its answer, done. Turn 1 also launches the agent, as the engine forced it: async. */
async function typedTurn($: Engine, clock: { now: number }, n: number, launch = false) {
  await $.prompt.submit({ text: `prompt ${n}`, wait: false, origin: { kind: 'composer' } })
  await $.turn.start({ text: `prompt ${n}`, turnId: `t${n}` })

  if (launch) {
    await $.session.append(respond([use('fw', 'Agent', {})], `l${n}`))
    await $.tool.call({ tool: 'Agent', description: 'Fix wave', prompt: 'go', tool_use_id: 'fw' } as never)
    await $.agent.spawn({
      tool_use_id: 'fw',
      prompt: 'go',
      description: 'Fix wave',
      subagentType: 'general-purpose',
      provider: { plugin: 'engine', tier: 'core' },
      parentModel: 'haiku',
      background: false,
      fork: false
    } as never)
  }

  await $.session.append(respond([use(`c${n}`, 'Bash', { command: `echo ${n}` })], `m${n}`))
  await $.tool.call({ tool: 'Bash', command: `echo ${n}`, tool_use_id: `c${n}` } as never)
  await $.session.append(respond([text(`answer ${n}`)], `a${n}`))
  clock.now += 2_000
  await $.turn.complete({ answer: `answer ${n}`, durationMs: 2_000, isAborted: false, turnId: `t${n}`, reason: 'answer' })
  clock.now += 30_000
}

/** The agent's report, and the turn the engine starts for it. */
async function reported($: Engine, clock: { now: number }) {
  await $.agent.report({
    agentId: 'ag-Fix wave',
    subagentType: 'general-purpose',
    provider: { plugin: 'engine', tier: 'core' },
    status: 'completed',
    text: 'fixed'
  } as never)
  await $.prompt.submit({ text: '<task-notification>fw completed', wait: false, origin: { kind: 'task-notification' } })
  await $.turn.start({ text: '<task-notification>', turnId: 'r1' })
  await $.session.append(respond([text('The fix wave is done.')], 'ar'))
  clock.now += 1_000
  await $.turn.complete({ answer: 'x', durationMs: 1_000, isAborted: false, turnId: 'r1', reason: 'answer' })
}

type Pane = {
  press: (k: { key: string }) => Promise<unknown>
  redraw: () => Promise<unknown>
  findAll: (q: { type: string }) => Promise<{ text: string }[]>
  unmount: () => Promise<unknown>
}
const rowsOf = async (pane: Pane): Promise<string[]> => {
  await pane.redraw()

  return [...new Set((await pane.findAll({ type: 'Text' })).map(t => t.text).filter(t => t.trim().length > 0 && !t.includes('\n')))]
}
/** The pane's timeline rows and its Agents tab's, docked and focused. */
async function paneNow($: Engine): Promise<{ timeline: string[]; agents: string[] }> {
  const pane = (await $.ui.mount({ ...PANE, props: { ...PANE.props, isFocused: true } })) as unknown as Pane
  const timeline = await rowsOf(pane)
  await pane.press({ key: 'key-5' })
  const agents = await rowsOf(pane)
  await pane.unmount()

  return { timeline, agents }
}
const steps = async ($: Engine, args: string) =>
  ((await $.command.run({ command: 'steps', args, presentation: { columns: 127, rows: 50, isFullscreen: true } } as never)) as { text?: string }).text ?? ''

async function start($: Engine, on: On): Promise<{ now: number }> {
  const clock = { now: T0 }
  engine(on, clock)
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await (await $.ui.mount(PANE)).unmount()

  return clock
}

test('8.9: an agent the engine ran in the background (`async_launched`, `background: false`) makes its turn wait on it', ON, async ($, on) => {
  const clock = await start($, on)
  await typedTurn($, clock, 1, true)

  const { timeline } = await paneNow($)
  expect(timeline.some(r => /Waiting on 1 agent/.test(r))).toBe(true)
})

test('8.9: an agent spanning two turns stays in the Agents tab, from turn 1, counted; the head says it runs; turn 2 has its own receipt', ON, async ($, on) => {
  const clock = await start($, on)
  await typedTurn($, clock, 1, true)
  await typedTurn($, clock, 2)

  const { timeline, agents } = await paneNow($)
  expect(timeline.some(r => /AGENTS 1\b/.test(r))).toBe(true)
  expect(timeline.some(r => /TURN 2\b/.test(r) && /DONE/.test(r))).toBe(true)
  expect(timeline.some(r => /^ {2}1 agent running · from turn 1\b/.test(r))).toBe(true)
  expect(timeline.some(r => /Waiting on/.test(r))).toBe(false)
  expect(agents.some(r => /Fix wave/.test(r))).toBe(true)
  expect(agents.some(r => /from turn 1\b/.test(r))).toBe(true)

  // It reports: its result settles its launch in turn 1, and the head's line goes.
  await reported($, clock)
  expect(await steps($, '1 all')).toMatch(/agent .*Fix wave.*1 done|1 done/)
  expect((await paneNow($)).timeline.some(r => /agent running/.test(r))).toBe(false)
})

test('8.9: an agent spanning three turns still shows from turn 1 in turn 3, and its result settles turn 1, two turns back', ON, async ($, on) => {
  const clock = await start($, on)
  await typedTurn($, clock, 1, true)
  await typedTurn($, clock, 2)
  await typedTurn($, clock, 3)

  const { timeline, agents } = await paneNow($)
  expect(timeline.some(r => /AGENTS 1\b/.test(r))).toBe(true)
  expect(timeline.some(r => /TURN 3\b/.test(r) && /DONE/.test(r))).toBe(true)
  expect(timeline.some(r => /^ {2}1 agent running · from turn 1\b/.test(r))).toBe(true)
  expect(agents.some(r => /from turn 1\b/.test(r))).toBe(true)

  await reported($, clock)
  const one = await steps($, '1 all')
  expect(one).toMatch(/1 done/)
  expect(await steps($, '3 all')).not.toMatch(/Fix wave/)
})
