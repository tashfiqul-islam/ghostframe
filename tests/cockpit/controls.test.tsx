import { expect, test } from 'claude-code/testing'

import { holdTimers } from '../support/clock'
import { programs } from '../support/programs'
import { ON, PANE, T0 } from '../support/cockpit'
import type { Engine, On } from '../support/engine'

// Issue #152: a step whose command held a terminal control character made the engine refuse the Text, so it drew its
// own component for the pane and the pane's keys were gone. Cockpit draws such a character itself, visibly: C0 as its
// Control Pictures glyph (ESC as `␛`), DEL as `␡`, C1 as `\x85`; never raw, never a fallback.
// oxlint-disable-next-line eslint/no-control-regex -- control characters are what this test looks for
const RAW_CONTROL = /[\x00-\x08\x0b-\x1f\x7f-\x9f]/

// The row's subject ends at the `;` that starts the next statement (the failure key's statement), as for any command.
const KINDS = [
  { kind: 'ESC', raw: 'echo a\x1b[201~b\x1b]52;c;ZXZpbA==', shown: 'echo a␛[201~b␛]52' },
  { kind: 'BEL', raw: 'echo a\x07b', shown: 'echo a␇b' },
  { kind: 'NUL', raw: 'echo a\x00b', shown: 'echo a␀b' },
  { kind: 'carriage return', raw: 'echo a\rb', shown: 'echo a␍b' },
  { kind: 'other C0', raw: 'echo a\x01\x08\x1fb', shown: 'echo a␁␈␟b' },
  { kind: 'DEL', raw: 'echo a\x7fb', shown: 'echo a␡b' },
  { kind: 'C1', raw: 'echo a\x85\x9bb', shown: 'echo a\\x85\\x9bb' }
] as const

const FAIL = 'PLACEHOLDER'

function engine(on: On, copies: string[], isFailing = false) {
  on('clock.now', () => ({ value: T0 }))
  holdTimers(on)
  programs(on)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.copy', (_, e) => {
    copies.push(e.text)

    return { value: { isCopied: true } }
  })
  on('ui.focus', { plugin: '*' }, () => ({}))
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on(
    'tool.call',
    () => (isFailing ? { result: { stdout: FAIL, stderr: '' }, isError: true, text: FAIL } : { result: { stdout: 'ok', stderr: '' }, text: 'ok' }) as never
  )
  // The engine's own component, as the engine falls back to it: one marker Text.
  on('ui.render', ($, e) => $.ui.resolve(e).Text({ children: 'engine' }))
}

const pane = { ...PANE, props: { ...PANE.props, isFocused: true } }

async function turn($: Engine, calls: readonly Record<string, unknown>[]) {
  await $.prompt.submit({ text: 'go', wait: false, origin: { kind: 'composer' } })
  await $.turn.start({ text: 'go', turnId: 't1' })
  for (const c of calls) await $.tool.call(c as never)
}

type Tree = { findAll: (q: { type: string }) => Promise<{ text: string; props: Record<string, unknown> }[]> }

const textsOf = async (ui: Tree): Promise<string[]> => (await ui.findAll({ type: 'Text' })).map(t => t.text)
const hotkeysOf = async (ui: Tree): Promise<unknown[]> => (await ui.findAll({ type: 'Button' })).map(b => b.props['hotkey']).filter(k => typeof k === 'string')

for (const { kind, raw, shown } of KINDS) {
  test(`a command with ${kind} is drawn by Cockpit, visibly, and the pane keeps its keys (#152)`, ON, async ($, on) => {
    const copies: string[] = []
    engine(on, copies)
    await turn($, [{ tool: 'Bash', command: raw, tool_use_id: 'b1' }])
    const ui = await $.ui.mount(pane)

    // Not the engine's component: the pane's own keys are there.
    expect(await hotkeysOf(ui)).toContain('c')
    const drawn = await textsOf(ui)

    expect(drawn.some(t => t.includes(shown))).toBe(true)
    expect(drawn.filter(t => RAW_CONTROL.test(t))).toEqual([])
    await ui.unmount()
  })
}

test('the same command opens in the drawer and `c` copies it without a control (#152)', ON, async ($, on) => {
  const copies: string[] = []
  engine(on, copies, true)
  await turn($, [{ tool: 'Bash', command: 'echo a\x1b[201~b\x1b]52;c;ZXZpbA==\x07c\x00d', tool_use_id: 'b1' }])
  const ui = await $.ui.mount(pane)

  await ui.press({ key: 'step:b1' })
  await ui.redraw()
  const drawn = await textsOf(ui)

  expect(await hotkeysOf(ui)).toContain('c')
  expect(drawn).toContainEqual(expect.stringMatching(/^ {6}shell {3}echo a␛\[201~b␛\]52 /))
  expect(drawn.filter(t => RAW_CONTROL.test(t))).toEqual([])
  await ui.press({ key: 'key-c' })
  expect(copies).toHaveLength(1)
  expect(copies[0]).not.toMatch(RAW_CONTROL)
  await ui.unmount()
})

test('a path, a query and a pattern with a control are drawn visibly too (#152)', ON, async ($, on) => {
  engine(on, [])
  await turn($, [
    { tool: 'Read', file_path: 'src/a\x1bb.ts', tool_use_id: 'r1' },
    { tool: 'WebSearch', query: 'find\x07me', tool_use_id: 'w1' },
    { tool: 'Grep', pattern: 'x\x00y', tool_use_id: 'g1' }
  ])
  const ui = await $.ui.mount(pane)
  const drawn = (await textsOf(ui)).join('\n')

  expect(await hotkeysOf(ui)).toContain('c')
  expect(drawn).toContain('a␛b.ts')
  expect(drawn).toContain('find␇me')
  expect(drawn).toContain('x␀y')
  expect(drawn).not.toMatch(RAW_CONTROL)
  await ui.unmount()
})
