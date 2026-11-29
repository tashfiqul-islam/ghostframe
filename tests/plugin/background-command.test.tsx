import { expect, test } from 'claude-code/testing'

import { holdTimers } from '../support/clock'
import { ON, PANE, T0 } from '../support/cockpit'
import { text, use } from '../support/docked'
import type { Engine, On } from '../support/engine'
import { answerSessionEnd } from '../support/history'
import { respond } from '../support/respond'

// A command run in the background, end to end: its call returns with a task id, the turn ends while it runs, and the
// engine's notice (`Background command "…" completed (exit code 0)`, its `<tool-use-id>` the call) settles its row.
const NOTICE = (exit: number) =>
  `<task-notification>\n<task-id>bxk1</task-id>\n<tool-use-id>b1</tool-use-id>\n<status>completed</status>\n<summary>Background command "Wait 8 seconds" completed (exit code ${exit})</summary>\n<duration_ms>8000</duration_ms>\n</task-notification>`

function engine(on: On, clock: { now: number }) {
  answerSessionEnd(on)
  on('clock.now', () => ({ value: clock.now }))
  holdTimers(on)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.panes', () => ({ value: [{ id: 'cockpit', title: 'cockpit', isShown: true, isFocused: false, isPlaced: true }] }))
  on('session.id', () => ({ value: 's1' }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.messages', () => ({ value: [] }))
  on('ui.log', () => ({ value: undefined }))
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('tool.call', () => ({ result: { stdout: '', stderr: '', backgroundTaskId: 'bxk1' }, text: 'Command running in background with ID: bxk1' }))
  on('agent.list', () => ({ value: [] as never }))
  on('ui.render', ($, e) => $.ui.resolve(e).Text({ children: 'engine' }))
}

async function paneRows($: Engine): Promise<string[]> {
  const pane = await $.ui.mount(PANE)
  const rows = (await pane.findAll({ type: 'Text' })).map(t => t.text).filter(t => /shell bun/.test(t) && !t.includes('\n'))
  await pane.unmount()

  return rows
}

for (const exit of [0, 1]) {
  test(`a background command reads in background past its turn; its notice settles it, exit ${exit}`, ON, async ($, on) => {
    const clock = { now: T0 }
    engine(on, clock)
    await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
    await $.prompt.submit({ text: 'wait in the background', wait: false, origin: { kind: 'composer' } })
    await $.turn.start({ text: 'wait in the background', turnId: 't1' })
    await $.session.append(respond([use('b1', 'Bash', { command: 'bun -e "await Bun.sleep(8000)"', run_in_background: true })], 'm1'))
    await $.tool.call({ tool: 'Bash', command: 'bun -e "await Bun.sleep(8000)"', run_in_background: true, tool_use_id: 'b1' } as never)
    await $.session.append(respond([text('Started it in the background.')], 'a1'))
    clock.now += 1_000
    await $.turn.complete({ answer: 'x', durationMs: 1_000, isAborted: false, turnId: 't1', reason: 'answer' })

    expect((await paneRows($)).join('\n')).toMatch(/in background/)

    clock.now += 8_000
    await $.prompt.submit({ text: NOTICE(exit), wait: false, origin: { kind: 'task-notification' } })

    const rows = (await paneRows($)).join('\n')
    expect(rows).toMatch(new RegExp(`exit ${exit} · 8s`))
    expect(rows).not.toMatch(/in background/)
    // Its status: the outcome and how long the command ran, as its result says (8s), not its call's moment.
    expect(rows).toMatch(exit === 0 ? /✓ +8s/ : /× +8s/)
  })
}
