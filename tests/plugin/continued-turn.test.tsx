import { expect, test } from 'claude-code/testing'

import { holdTimers } from '../support/clock'
import { ON, PANE, T0 } from '../support/cockpit'
import { text, use } from '../support/docked'
import type { Engine, On } from '../support/engine'
import { respond } from '../support/respond'

// A typed turn runs on through several engine turns: an agent's report or a task's notice starts the next one, and
// the step log keeps them all (#140). Seen live (Claude Code 2.1.335, two batches of background agents, 49 minutes):
// the pane head read `✓ DONE · TURN 1 · 13:52:36 → 14:41:36` while Claude Code was working on the next engine turn.
// Its end time stays until the last engine turn ends, and its pill is LIVE for as long as the typed turn is.

const NOTICE =
  '<task-notification>\n<task-id>x</task-id>\n<tool-use-id>x</tool-use-id>\n<status>completed</status>\n<summary>done</summary>\n</task-notification>'

/** The engine, with a gate on the first `clock.now` asked after `holdNext()`: a hook of the engine's that is slow to answer. */
function engine(on: On, clock: { now: number }) {
  let gate: Promise<void> | undefined
  let open: (() => void) | undefined

  on('clock.now', async () => {
    const held = gate

    gate = undefined
    await held

    return { value: clock.now }
  })
  holdTimers(on)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('tool.call', () => ({ result: { stdout: 'ok', stderr: '' }, text: 'ok' }))
  on('agent.list', () => ({ value: [] as never }))
  on('ui.log', () => ({ value: undefined }))
  on('ui.render', ($, e) => $.ui.resolve(e).Text({ children: 'engine' }))

  return {
    holdNext() {
      gate = new Promise<void>(resolve => (open = resolve))
    },
    release() {
      open?.()
    }
  }
}

type Mounted = { redraw: () => Promise<unknown>; findAll: (q: { type: string }) => Promise<{ text: string }[]>; unmount: () => Promise<unknown> }
const rowsOf = async (pane: Mounted): Promise<string[]> => {
  await pane.redraw()

  return [...new Set((await pane.findAll({ type: 'Text' })).map(t => t.text).filter(t => t.trim().length > 0 && !t.includes('\n')))]
}
/** The head's pill row: `▐ ● LIVE ▌  TURN 1  13:52:36 → now`. */
const headOf = async (pane: Mounted): Promise<string> => (await rowsOf(pane)).find(r => /^ {2}▐ /.test(r))?.trimEnd() ?? '(no head)'

/** A typed turn with one shell step and its answer, ended. */
async function typedTurn($: Engine, clock: { now: number }) {
  await $.prompt.submit({ text: 'check the repo', wait: false, origin: { kind: 'composer' } })
  await $.turn.start({ text: 'check the repo', turnId: 't1' })
  await $.session.append(respond([use('c1', 'Bash', { command: 'echo 1' })], 'm1'))
  await $.tool.call({ tool: 'Bash', command: 'echo 1', tool_use_id: 'c1' } as never)
  await $.session.append(respond([text('Waiting for the verifiers.')], 'a1'))
  clock.now += 2_000
}

const complete = ($: Engine, turnId: string, durationMs: number) => $.turn.complete({ answer: 'x', durationMs, isAborted: false, turnId, reason: 'answer' })

test('8.2: a notice that starts an engine turn of the typed turn puts its head back to LIVE, its end time cleared, until that turn ends', ON, async ($, on) => {
  const clock = { now: T0 }
  engine(on, clock)
  const pane = (await $.ui.mount(PANE)) as unknown as Mounted
  await typedTurn($, clock)
  await complete($, 't1', 2_000)
  expect(await headOf(pane)).toMatch(/▐ ✓ DONE ▌ {2}TURN 1 +\d\d:\d\d:\d\d → \d\d:\d\d:\d\d$/)

  // The notice comes, and the engine starts a turn for it a moment later: Claude Code is working from the notice.
  clock.now += 30_000
  await $.prompt.submit({ text: NOTICE, wait: false, origin: { kind: 'task-notification' } })
  expect(await headOf(pane)).toMatch(/▐ ● LIVE ▌ {2}TURN 1 .*→ now$/)

  await $.turn.start({ text: '<task-notification>', turnId: 'r1' })
  expect(await headOf(pane)).toMatch(/▐ ● LIVE ▌ {2}TURN 1 .*→ now$/)

  clock.now += 3_000
  await complete($, 'r1', 3_000)
  expect(await headOf(pane)).toMatch(/▐ ✓ DONE ▌ {2}TURN 1 +\d\d:\d\d:\d\d → \d\d:\d\d:\d\d$/)
  await pane.unmount()
})

test('8.2: an engine turn whose end is slow to be noted does not end the typed turn the next engine turn has taken on', ON, async ($, on) => {
  const clock = { now: T0 }
  const gate = engine(on, clock)
  const pane = (await $.ui.mount(PANE)) as unknown as Mounted
  await typedTurn($, clock)

  // The first engine turn ends, but its end is held (a slow note of the files it changed); meanwhile a notice starts the next.
  gate.holdNext()
  const ending = complete($, 't1', 2_000)
  clock.now += 30_000
  await $.prompt.submit({ text: NOTICE, wait: false, origin: { kind: 'task-notification' } })
  await $.turn.start({ text: '<task-notification>', turnId: 'r1' })
  gate.release()
  await ending

  expect(await headOf(pane)).toMatch(/▐ ● LIVE ▌ {2}TURN 1 .*→ now$/)

  clock.now += 3_000
  await complete($, 'r1', 3_000)
  expect(await headOf(pane)).toMatch(/▐ ✓ DONE ▌ {2}TURN 1 +\d\d:\d\d:\d\d → \d\d:\d\d:\d\d$/)
  await pane.unmount()
})

test('8.2: a notice that reaches the idle session while the turn`s end is still being noted keeps the head LIVE through that end', ON, async ($, on) => {
  const clock = { now: T0 }
  const gate = engine(on, clock)
  const pane = (await $.ui.mount(PANE)) as unknown as Mounted
  await typedTurn($, clock)

  // The engine's turn ended and its notice came a millisecond later, before the end was noted.
  gate.holdNext()
  const ending = complete($, 't1', 2_000)
  clock.now += 1
  await $.prompt.submit({ text: NOTICE, wait: false, origin: { kind: 'task-notification' } })
  gate.release()
  await ending
  expect(await headOf(pane)).toMatch(/▐ ● LIVE ▌ {2}TURN 1 .*→ now$/)

  await $.turn.start({ text: '<task-notification>', turnId: 'r1' })
  clock.now += 3_000
  await complete($, 'r1', 3_000)
  expect(await headOf(pane)).toMatch(/▐ ✓ DONE ▌ {2}TURN 1 +\d\d:\d\d:\d\d → \d\d:\d\d:\d\d$/)
  await pane.unmount()
})
