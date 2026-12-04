import { expect, test } from 'claude-code/testing'

import { OFF, ON, PANE, T0, VIEW } from '../support/cockpit'
import { NARRATION, engine, CALLS, fixedTurn, message, ANSWER, text, use } from '../support/docked'
import { respond } from '../support/respond'
import type { Call } from '../support/docked'

// Phase 4, the quiet left: while Cockpit is on and its pane docked, the transcript shows the conversation only, in Cockpit's
// look (7.10, 7.12): `↗` rows, the failure card, the receipt.

/** A drawn tree's rows: each row is one Text whose parts are Texts inside it; trailing blanks dropped, blank rows kept out. */
async function rowsIn(ui: { findAll: (q: { type: string }) => Promise<{ text: string }[]> }): Promise<string[]> {
  const texts = (await ui.findAll({ type: 'Text' })).map(x => x.text)

  return texts.filter((x, i) => x.trim().length > 0 && !texts.slice(0, i).some(o => o !== x && o.includes(x))).map(x => x.trimEnd())
}
const receipt = (durationMs: number) =>
  ({ plugin: 'ghostframe', surface: 'terminal', component: 'TurnDuration', viewport: VIEW, props: { word: 'Baked', durationMs } }) as const
const group = (calls: unknown[]) =>
  ({
    plugin: 'ghostframe',
    surface: 'terminal',
    component: 'ToolGroup',
    viewport: VIEW,
    props: { calls, isActive: false, isExpanded: false, isCallsOnly: true }
  }) as never

const groupCall = (id: string, command: string, output: Record<string, unknown>) => ({
  tool_use_id: id,
  tool: 'Bash',
  input: { command },
  isRunning: false,
  isErrored: false,
  isInterrupted: false,
  output
})

test('docked: a tool group draws nothing: no activity header, no summary', ON, async ($, on) => {
  const clock = { now: T0 }
  engine(on, CALLS, clock)
  const pane = await $.ui.mount(PANE)
  await fixedTurn($, clock)

  const ui = await $.ui.mount(group([groupCall('t1', 'bun test width', { stdout: ' 12 pass\n 2 fail\n', stderr: '' })]))
  expect(await ui.find({ type: 'Text', text: /\S/ })).toBeUndefined()
  await ui.unmount()
  await pane.unmount()
})

test('docked: a commit, a push and a pull request each leave one `↗` row (7.10, E.5)', ON, async ($, on) => {
  const clock = { now: T0 }
  engine(on, [], clock)
  const pane = await $.ui.mount(PANE)

  const ui = await $.ui.mount(
    group([
      groupCall('c1', 'git commit -m "ci: pin Bun"', { stdout: '[fix/ci 7be09d2] ci: pin Bun\n 1 file changed\n', stderr: '' }),
      groupCall('p1', 'git push -u origin fix/ci', { stdout: '', stderr: ' * [new branch]      fix/ci -> fix/ci\n' }),
      groupCall('g1', 'gh pr create --fill', { stdout: 'https://github.com/o/r/pull/12\n', stderr: '' })
    ])
  )
  const rows = await rowsIn(ui)
  expect(rows).toEqual(['             ↗  committed   7be09d2 ci: pin Bun', '             ↗  pushed   fix/ci · origin', '             ↗  opened   PR #12'])
  await ui.unmount()
  await pane.unmount()
})

test('docked: the receipt replaces the footer: `done`, the counts, and the one clock the pane shows', ON, async ($, on) => {
  const clock = { now: T0 }
  engine(on, CALLS, clock)
  const pane = await $.ui.mount(PANE)
  await fixedTurn($, clock)

  // The footer draws nothing; the answer ends with the receipt.
  const footer = await $.ui.mount(receipt(160_000))
  expect(await footer.find({ type: 'Text', text: /\S/ })).toBeUndefined()
  await footer.unmount()

  const ui = await $.ui.mount(message(ANSWER))
  const rows = (await rowsIn(ui)).filter(r => /DONE/.test(r))
  expect(rows).toHaveLength(1)
  expect(rows[0]).toMatch(/^ {6}2m 44s ✓  DONE   [⣀-⣿]+   3 steps · 1 fixed · 1 file$/)
  expect(rows.some(r => /tokens|TURN/.test(r))).toBe(false)
  await ui.unmount()

  // The pane's head card reads the same duration on its stats row (13.9).
  expect((await rowsIn(pane)).find(r => /^ {2}3 steps/.test(r))).toMatch(/ 2m 44s$/)
  await pane.unmount()
})

test('docked: an answer drawn before its turn`s receipt is kept gets the receipt once it is, never another`s', ON, async ($, on) => {
  const clock = { now: T0 }
  engine(on, CALLS, clock)
  const pane = await $.ui.mount(PANE)
  await $.prompt.submit({ text: 'run it', wait: false, origin: { kind: 'composer' } })
  await $.turn.start({ text: 'run it', turnId: 't1' })
  await $.session.append(respond([text('All done.')], 'r1'))

  const ui = await $.ui.mount(message('All done.'))
  expect((await rowsIn(ui)).some(r => /DONE/.test(r))).toBe(false)

  clock.now = T0 + 9_000
  await $.turn.complete({ answer: 'x', durationMs: 9_000, isAborted: false, turnId: 't1', reason: 'answer' })
  await ui.redraw()
  expect((await rowsIn(ui)).find(r => /DONE/.test(r))).toMatch(/^ {10}9s ✓  DONE   [⣀-⣿]+   no steps$/)
  await ui.unmount()
  await pane.unmount()
})

test('docked: a failure nothing fixed gets the failure card above the FAILED receipt (7.8)', ON, async ($, on) => {
  const clock = { now: T0 }
  engine(on, [CALLS[0] as Call], clock)
  const pane = await $.ui.mount(PANE)
  await $.prompt.submit({ text: 'run the width tests', wait: false, origin: { kind: 'composer' } })
  await $.turn.start({ text: 'run the width tests', turnId: 't1' })
  await $.tool.call({ tool: 'Bash', command: 'bun test width', tool_use_id: 't1' } as never)
  await $.session.append(respond([text('Still failing.')], 'r1'))
  clock.now = T0 + 48_000
  await $.turn.complete({ answer: 'x', durationMs: 47_000, isAborted: false, turnId: 't1', reason: 'answer' })

  const ui = await $.ui.mount(message('Still failing.'))
  const rows = (await rowsIn(ui)).filter(r => /×/.test(r))
  expect(rows).toHaveLength(3)
  expect(rows[0]).toBe('             │    × 1 still failing')
  expect(rows[1]).toMatch(/^ {13}│ {4}× test bun test width +2 of 14 fail$/)
  expect(rows[2]).toMatch(/^ {9}48s ×  FAILED   [⣀-⣿]+   1 step · 1 still failing$/)
  await ui.unmount()
  await pane.unmount()
})

test('docked: a command that is no check, left failing, draws no failure card: `✓ DONE · 1 failed step` (13.1)', ON, async ($, on) => {
  const clock = { now: T0 }
  const exit3: Call = { id: 'x1', tool: 'Bash', input: { command: 'exit 3' }, result: { isError: true, text: 'Exit code 3', result: 'Exit code 3' }, ms: 1_000 }
  engine(on, [exit3], clock)
  const pane = await $.ui.mount(PANE)
  await $.prompt.submit({ text: 'exit 3', wait: false, origin: { kind: 'composer' } })
  await $.turn.start({ text: 'exit 3', turnId: 't1' })
  await $.tool.call({ tool: 'Bash', command: 'exit 3', tool_use_id: 'x1' } as never)
  await $.session.append(respond([text('It exits 3.')], 'r1'))
  clock.now = T0 + 3_000
  await $.turn.complete({ answer: 'x', durationMs: 3_000, isAborted: false, turnId: 't1', reason: 'answer' })

  const ui = await $.ui.mount(message('It exits 3.'))
  const rows = await rowsIn(ui)
  expect(rows.filter(r => /│ {4}×/.test(r))).toEqual([])
  expect(rows.find(r => /DONE/.test(r))).toMatch(/^ {10}3s ✓  DONE   [⣀-⣿]+   1 step · 1 failed step$/)
  await ui.unmount()
  await pane.unmount()
})

test('docked: a turn that committed names its commit at the receipt`s end, `↗ <sha>` (7.12)', ON, async ($, on) => {
  const clock = { now: T0 }
  const commit: Call = {
    id: 'c1',
    tool: 'Bash',
    input: { command: 'git commit -m "ci: pin Bun"' },
    result: { result: { stdout: '[fix/ci 7be09d2a1] ci: pin Bun\n 1 file changed\n', stderr: '' }, text: 'ok' },
    ms: 1_000
  }
  engine(on, [...CALLS, commit], clock)
  const pane = await $.ui.mount(PANE)
  await $.prompt.submit({ text: 'fix and commit', wait: false, origin: { kind: 'composer' } })
  await $.turn.start({ text: 'fix and commit', turnId: 't1' })

  for (const c of [...CALLS, commit]) await $.tool.call({ tool: c.tool, ...c.input, tool_use_id: c.id } as never)

  await $.session.append(respond([text('Committed.')], 'r9'))
  clock.now = T0 + 164_000
  await $.turn.complete({ answer: 'x', durationMs: 160_000, isAborted: false, turnId: 't1', reason: 'answer' })

  const ui = await $.ui.mount(message('Committed.'))
  expect((await rowsIn(ui)).find(r => /DONE/.test(r))).toMatch(/^ {6}2m 44s ✓  DONE   [⣀-⣿]+   4 steps · 1 fixed · 1 file · ↗ 7be09d2$/)
  await ui.unmount()
  await pane.unmount()
})

test('docked: an interrupted turn has no receipt (correction G)', ON, async ($, on) => {
  const clock = { now: T0 }
  engine(on, [], clock)
  const pane = await $.ui.mount(PANE)
  await $.turn.start({ text: 'sleep', turnId: 't1' })
  clock.now = T0 + 9_000
  await $.turn.complete({ answer: '', durationMs: 9_000, isAborted: true, turnId: 't1', reason: 'aborted' } as never)

  const ui = await $.ui.mount(receipt(9_000))
  expect(await ui.find({ type: 'Text', text: /\S/ })).toBeUndefined()
  await ui.unmount()
  await pane.unmount()
})

test('docked: nothing ghostframe draws on the left passes 120 columns, at any width (spec C)', ON, async ($, on) => {
  const clock = { now: T0 }
  engine(on, CALLS, clock)
  const pane = await $.ui.mount(PANE)
  await fixedTurn($, clock)

  for (const columns of [127, 167, 240]) {
    const viewport = { columns, rows: 50, isFullscreen: true }
    const long = `${ANSWER} ${'More words to fill a long paragraph that wraps over several rows. '.repeat(6)}`
    const sites = [await $.ui.mount({ ...message(long), viewport }), await $.ui.mount({ ...receipt(160_000), viewport })]

    for (const ui of sites) {
      for (const t of await ui.findAll({ type: 'Text' })) {
        for (const row of t.text.split('\n')) expect(row.length).toBeLessThanOrEqual(120)
      }

      await ui.unmount()
    }
  }

  await pane.unmount()
})

test('off: the transcript is as it was: narration and the old footer draw', OFF, async ($, on) => {
  const clock = { now: T0 }
  engine(on, CALLS, clock)
  await fixedTurn($, clock)

  const said = await $.ui.mount(message(NARRATION))
  expect(await said.find({ type: 'Text', text: /width tests first/ })).toBeDefined()
  await said.unmount()

  const footer = await $.ui.mount(receipt(160_000))
  expect(await footer.find({ type: 'Text', text: /^─ done/ })).toBeUndefined()
  expect(await footer.find({ type: 'Text', text: /2m 40s/ })).toBeDefined()
  await footer.unmount()
})

test('on, but no pane docked: the left is quiet too, in fallback: narration leaves it (E.3)', ON, async ($, on) => {
  const clock = { now: T0 }
  engine(on, CALLS, clock)
  await fixedTurn($, clock)

  const said = await $.ui.mount(message(NARRATION))
  expect(await said.find({ type: 'Text', text: /width tests first/ })).toBeUndefined()
  await said.unmount()
})

test('docked: a call the person`s Esc cut keeps the engine`s `⎿ Interrupted` row on the spine (7.14)', ON, async ($, on) => {
  const clock = { now: T0 }
  engine(on, [], clock)
  const pane = await $.ui.mount(PANE)
  await $.prompt.submit({ text: 'rename the tests', wait: false, origin: { kind: 'composer' } })
  await $.turn.start({ text: 'rename the tests', turnId: 't1' })
  await $.tool.call({ tool: 'Bash', command: 'git ls-files', tool_use_id: 'x1' } as never)

  const ui = await $.ui.mount(
    group([
      {
        tool_use_id: 'x1',
        tool: 'Bash',
        input: { command: 'git ls-files' },
        isRunning: false,
        isErrored: true,
        isInterrupted: true,
        output: 'User rejected tool use'
      }
    ])
  )
  expect((await rowsIn(ui)).filter(r => r.includes('Interrupted'))).toEqual(['             │  ⎿ Interrupted · What should Claude do instead?'])
  await ui.unmount()
  await pane.unmount()
})

test('docked: a call Esc cut at its dialog is interrupted, not DENIED; the person`s own `No` stays DENIED (7.14, 13.8)', ON, async ($, on) => {
  const clock = { now: T0 }
  const REJECTED =
    "The user doesn't want to proceed with this tool use. The tool use was rejected. STOP what you are doing and wait for the user to tell you how to proceed."
  // The engine's side: the call waits on its dialog. For `cut` the person presses Esc meanwhile (the Stop, then the
  // rejection); for `no` they choose No (the rejection alone).
  let release = () => {}
  const held = new Promise<void>(done => (release = done))
  engine(on, [], clock, async id => {
    if (id === 'cut') await held

    return { deny: REJECTED }
  })
  on('session.stop', (_, e) => ({ isTurnRunning: e.isTurnRunning }))
  const pane = await $.ui.mount(PANE)
  await $.prompt.submit({ text: 'list the files', wait: false, origin: { kind: 'composer' } })
  await $.turn.start({ text: 'list the files', turnId: 't1' })
  const call = (id: string) => ({
    tool_use_id: id,
    tool: 'Bash',
    input: { command: 'git ls-files' },
    isRunning: false,
    isErrored: true,
    isInterrupted: id === 'cut',
    output: REJECTED
  })

  const open = $.tool.call({ tool: 'Bash', command: 'git ls-files', tool_use_id: 'cut' } as never)
  await $.session.stop({ isTurnRunning: true })
  release()
  await open
  const cut = await $.ui.mount(group([call('cut')]))
  expect((await rowsIn(cut)).some(r => /DENIED/.test(r))).toBe(false)
  await cut.unmount()

  await $.tool.call({ tool: 'Bash', command: 'git ls-files', tool_use_id: 'no' } as never)
  const no = await $.ui.mount(group([call('no')]))
  expect((await rowsIn(no)).some(r => /DENIED/.test(r))).toBe(true)
  await no.unmount()
  await pane.unmount()
})

// The rows an answer draws before its first word: blank spine rows (7.4).
const leadOf = (rows: readonly string[]) => rows.findIndex(r => !/^ *│$/.test(r))

test('docked: an answer under calls that drew nothing has no blank row of its own: the card`s one is the only one (7.4)', ON, async ($, on) => {
  const clock = { now: T0 }
  engine(on, CALLS, clock)
  const pane = await $.ui.mount(PANE)
  await fixedTurn($, clock)

  // The call right before the answer (`bun test width`) drew nothing on the quiet left.
  const ui = await $.ui.mount(message(ANSWER))
  expect(leadOf(await rowsIn(ui))).toBe(0)
  await ui.unmount()
  await pane.unmount()
})

test('docked: an answer right under a call`s `↗` row keeps one blank row between them (7.4, 7.10)', ON, async ($, on) => {
  const clock = { now: T0 }
  const commit: Call = {
    id: 'c1',
    tool: 'Bash',
    input: { command: 'git commit -m "ci: pin Bun"' },
    result: { result: { stdout: '[fix/ci 7be09d2] ci: pin Bun\n 1 file changed\n', stderr: '' }, text: 'ok' },
    ms: 1_000
  }
  engine(on, [commit], clock)
  const pane = await $.ui.mount(PANE)
  await $.prompt.submit({ text: 'commit it', wait: false, origin: { kind: 'composer' } })
  await $.turn.start({ text: 'commit it', turnId: 't1' })
  await $.session.append(respond([use('c1', 'Bash', commit.input)], 'r1'))
  await $.tool.call({ tool: 'Bash', ...commit.input, tool_use_id: 'c1' } as never)
  const row = await $.ui.mount(
    group([groupCall('c1', 'git commit -m "ci: pin Bun"', { stdout: '[fix/ci 7be09d2] ci: pin Bun\n 1 file changed\n', stderr: '' })])
  )
  expect((await rowsIn(row)).some(r => /↗ {2}committed/.test(r))).toBe(true)
  await $.session.append(respond([text('Committed it.')], 'r2'))
  clock.now = T0 + 9_000
  await $.turn.complete({ answer: 'x', durationMs: 9_000, isAborted: false, turnId: 't1', reason: 'answer' })

  const ui = await $.ui.mount(message('Committed it.'))
  expect(leadOf(await rowsIn(ui))).toBe(1)
  await ui.unmount()
  await row.unmount()
  await pane.unmount()
})

test('docked: an answer right under a background launch keeps one blank row from the engine`s own launch list above it', ON, async ($, on) => {
  // Claude Code 2.1.335 draws `● 9 background agents launched (↓ to manage)` and a `├ ` row per agent at column 0, a row
  // of its own that raises no render site (spec 7.14): Cockpit cannot move it onto the spine, but it keeps the answer
  // below from touching it.
  const clock = { now: T0 }
  const launch: Call = {
    id: 'a1',
    tool: 'Agent',
    input: { description: 'Verifier v3-01', prompt: 'go', run_in_background: true },
    result: { result: { status: 'async_launched', agentId: 'x', description: 'x' }, text: 'launched' },
    ms: 1_000
  }
  engine(on, [launch], clock)
  on('agent.spawn', (_, e) => ({ model: 'haiku', agentId: `ag-${e.description}` }))
  on('ui.log', () => ({ value: undefined }))
  const pane = await $.ui.mount(PANE)
  await $.prompt.submit({ text: 'verify it', wait: false, origin: { kind: 'composer' } })
  await $.turn.start({ text: 'verify it', turnId: 't1' })
  await $.session.append(respond([use('a1', 'Agent', launch.input)], 'r1'))
  await $.tool.call({ tool: 'Agent', ...launch.input, tool_use_id: 'a1' } as never)
  await $.agent.spawn({
    tool_use_id: 'a1',
    prompt: 'go',
    description: 'Verifier v3-01',
    subagentType: 'general-purpose',
    provider: { plugin: 'engine', tier: 'core' },
    parentModel: 'haiku',
    background: true,
    fork: false
  } as never)
  await $.session.append(respond([text('Nine verifiers are running.')], 'r2'))
  clock.now = T0 + 9_000
  await $.turn.complete({ answer: 'x', durationMs: 9_000, isAborted: false, turnId: 't1', reason: 'answer' })

  const ui = await $.ui.mount(message('Nine verifiers are running.'))
  expect(leadOf(await rowsIn(ui))).toBe(1)
  await ui.unmount()
  await pane.unmount()
})

test('docked: an answer right under a foreground agent gets no blank row for a launch list the engine does not draw', ON, async ($, on) => {
  // A foreground agent returns its report in the call: the engine draws no list of launches, so no row stands for one.
  const clock = { now: T0 }
  const launch: Call = {
    id: 'a1',
    tool: 'Agent',
    input: { description: 'Verifier v3-01', prompt: 'go' },
    result: { result: { status: 'async_launched', agentId: 'x', description: 'x' }, text: 'launched' },
    ms: 1_000
  }
  engine(on, [launch], clock)
  on('agent.spawn', (_, e) => ({ model: 'haiku', agentId: `ag-${e.description}` }))
  on('ui.log', () => ({ value: undefined }))
  const pane = await $.ui.mount(PANE)
  await $.prompt.submit({ text: 'verify it', wait: false, origin: { kind: 'composer' } })
  await $.turn.start({ text: 'verify it', turnId: 't1' })
  await $.session.append(respond([use('a1', 'Agent', launch.input)], 'r1'))
  await $.tool.call({ tool: 'Agent', ...launch.input, tool_use_id: 'a1' } as never)
  await $.agent.spawn({
    tool_use_id: 'a1',
    prompt: 'go',
    description: 'Verifier v3-01',
    subagentType: 'general-purpose',
    provider: { plugin: 'engine', tier: 'core' },
    parentModel: 'haiku',
    background: false,
    fork: false
  } as never)
  await $.session.append(respond([text('Nine verifiers are running.')], 'r2'))
  clock.now = T0 + 9_000
  await $.turn.complete({ answer: 'x', durationMs: 9_000, isAborted: false, turnId: 't1', reason: 'answer' })

  const ui = await $.ui.mount(message('Nine verifiers are running.'))
  expect(leadOf(await rowsIn(ui))).toBe(0)
  await ui.unmount()
  await pane.unmount()
})
