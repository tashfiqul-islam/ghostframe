import { expect, mock, test } from 'claude-code/testing'

import { holdTimers } from '../support/clock'
import { ON, PANE, T0 } from '../support/cockpit'
import { text, use } from '../support/docked'
import type { Engine, On } from '../support/engine'
import { answerSessionEnd } from '../support/history'
import { respond } from '../support/respond'

// #132: the timeline's narration group (8.3) split into step rows once the turn ended. The narration's flow stamp is
// the typed turn's first engine turn's; after its agents report, the log is on a report turn, and the pane looked for
// working sentences in that engine turn alone.
const ASYNC = { result: { status: 'async_launched', agentId: 'x', description: 'x' }, text: 'launched' }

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
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  mock.store(on)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('tool.call', (_, e) => (e.tool === 'Agent' ? ASYNC : { result: { stdout: 'a\nb', stderr: '' }, text: 'a\nb' }) as never)
  on('agent.spawn', (_, e) => ({ model: 'haiku', agentId: `ag-${e.description}` }))
  on('agent.report', (_, e) => ({ text: e.text }))
  on('agent.list', () => ({ value: [] as never }))
  on('ui.render', ($, e) => $.ui.resolve(e).Text({ children: 'engine' }))
}

async function timeline($: Engine): Promise<string[]> {
  const pane = await $.ui.mount(PANE)
  const rows = (await pane.findAll({ type: 'Text' })).map(t => t.text).filter(t => !t.includes('\n') && /reading|shell ls|read package/i.test(t))
  await pane.unmount()

  return [...new Set(rows)]
}

test('#132: the narration group stays a group after the turn`s agents report and the turn ends', ON, async ($, on) => {
  const clock = { now: T0 }
  engine(on, clock)
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await $.prompt.submit({ text: 'audit it', wait: false, origin: { kind: 'composer' } })
  await $.turn.start({ text: 'audit it', turnId: 't1' })
  // The narration, then the steps under it, then a background agent.
  await $.session.append(respond([text('I am reading the package file first, then launching an auditor.'), use('c1', 'Bash', { command: 'ls' })], 'm1'))
  await $.tool.call({ tool: 'Bash', command: 'ls', tool_use_id: 'c1' } as never)
  await $.session.append(respond([use('a1', 'Agent', {})], 'm2'))
  await $.tool.call({ tool: 'Agent', description: 'Audit', prompt: 'go', run_in_background: true, tool_use_id: 'a1' } as never)
  await $.agent.spawn({
    tool_use_id: 'a1',
    prompt: 'go',
    description: 'Audit',
    subagentType: 'Explore',
    provider: { plugin: 'engine', tier: 'core' },
    parentModel: 'haiku',
    background: true,
    fork: false
  } as never)
  await $.session.append(respond([text('Launched.')], 'm3'))
  clock.now += 2_000
  await $.turn.complete({ answer: 'Launched.', durationMs: 2_000, isAborted: false, turnId: 't1', reason: 'answer' })

  expect((await timeline($)).some(r => /I am reading the package/.test(r))).toBe(true)

  // The agent reports: a turn of its own the engine starts, which carries the typed turn on.
  clock.now += 5_000
  await $.agent.report({ agentId: 'ag-Audit', subagentType: 'Explore', provider: { plugin: 'engine', tier: 'core' }, status: 'completed', text: 'ok' } as never)
  await $.prompt.submit({
    text: '<task-notification>\n<tool-use-id>a1</tool-use-id>\n<summary>Agent "Audit" finished</summary>\n</task-notification>',
    wait: false,
    origin: { kind: 'task-notification' }
  })
  await $.turn.start({ text: '<task-notification>', turnId: 'r1' })
  await $.session.append(respond([text('The auditor is done.')], 'm4'))
  clock.now += 1_000
  await $.turn.complete({ answer: 'The auditor is done.', durationMs: 1_000, isAborted: false, turnId: 'r1', reason: 'answer' })

  const rows = await timeline($)
  expect(rows.some(r => /I am reading the package/.test(r))).toBe(true)
  expect(rows.some(r => /shell ls/.test(r))).toBe(false)

  // Kept in history: the next typed turn starts, and turn 1 pinned (`/steps 1`) still draws its narration group.
  await $.prompt.submit({ text: 'next', wait: false, origin: { kind: 'composer' } })
  await $.turn.start({ text: 'next', turnId: 't2' })
  await $.turn.complete({ answer: 'ok', durationMs: 1_000, isAborted: false, turnId: 't2', reason: 'answer' })
  await $.command.run({ command: 'steps', args: '1', presentation: { columns: 127, rows: 50, isFullscreen: true } } as never)
  const pinned = await timeline($)
  expect(pinned.some(r => /I am reading the package/.test(r))).toBe(true)
  expect(pinned.some(r => /shell ls/.test(r))).toBe(false)
})
