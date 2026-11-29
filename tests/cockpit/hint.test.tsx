import { expect, test } from 'claude-code/testing'

import { holdTimers } from '../support/clock'
import { OFF, ON, PANE, T0, VIEW } from '../support/cockpit'

// The engine's `(ctrl+b to run in background)` pill (its ToolProgress site, kind background_hint), seen at column 5
// under a running step: with Cockpit on it draws nothing and the live area's row for that step carries the key (7.11);
// with Cockpit off the engine draws it as it does.
const PILL = {
  plugin: 'ghostframe',
  surface: 'terminal',
  component: 'ToolProgress',
  viewport: VIEW,
  props: { tool_use_id: 'b1', kind: 'background_hint', hint: '(ctrl+b to run in background)' }
} as const
const SPINNER = {
  plugin: 'ghostframe',
  surface: 'terminal',
  component: 'Spinner',
  viewport: VIEW,
  props: { word: 'Sauteing', message: null, suffix: '…', mode: 'tool-use' }
} as const

test('7.11: with Cockpit on, the pill draws nothing, and the live row says the running step can go to the background', ON, async ($, on) => {
  let now = T0
  let release: (v: unknown) => void = () => undefined
  on('clock.now', () => ({ value: now }))
  holdTimers(on)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('prompt.submit', (_, e) => ({ text: e.text }))
  // The engine draws the pill as its props say: its hint, or nothing for an empty one.
  on('ui.render', ($$, e) => $$.ui.resolve(e).Text({ children: e.component === 'ToolProgress' ? String((e.props as { hint?: string }).hint ?? '') : 'engine' }))
  // The command runs on: its call has not returned while the live row is drawn.
  on('tool.call', () => new Promise(done => (release = done)) as never)

  await $.prompt.submit({ text: 'wait a while', wait: false, origin: { kind: 'composer' } })
  await $.turn.start({ text: 'wait a while', turnId: 't1' })
  const pane = await $.ui.mount(PANE)
  const call = $.tool.call({ tool: 'Bash', command: 'bun -e "await Bun.sleep(20000)"', tool_use_id: 'b1' } as never)
  now = T0 + 14_000

  const pill = await $.ui.mount(PILL)
  expect((await pill.findAll({ type: 'Text' })).map(t => t.text).join('')).toBe('')
  await pill.unmount()

  const live = await $.ui.mount(SPINNER)
  const rows = (await live.findAll({ type: 'Text' })).map(t => t.text)
  await live.unmount()
  expect(rows.some(r => /▸ shell {2}bun -e .*running · ctrl\+b background *$/.test(r))).toBe(true)

  release({ result: { stdout: '', stderr: '' }, text: '' })
  await call
  await pane.unmount()
})

test('7.11: with Cockpit off, the engine draws the pill as it does', OFF, async ($, on) => {
  on('ui.render', ($$, e) => $$.ui.resolve(e).Text({ children: String((e.props as { hint?: string }).hint ?? '') }))

  const pill = await $.ui.mount(PILL)
  expect((await pill.findAll({ type: 'Text' })).map(t => t.text).join('')).toBe('(ctrl+b to run in background)')
  await pill.unmount()
})
