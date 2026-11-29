import { expect, test } from 'claude-code/testing'

import { isRewindCheckDue, rewindIntervalOf } from '../../hooks/cockpit/log'
import { PANE, VIEW } from '../support/cockpit'
import { holdTimers } from '../support/clock'

// Cockpit is on by default; this test says so with ON.
test('from tool.call to the pane: the main loop`s calls are the turn`s [ STEPS ]', { options: { cockpit: true } }, async ($, on) => {
  let now = 1_000_000
  on('clock.now', () => ({ value: (now += 1_000) }))
  holdTimers(on)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('tool.call', () => ({ result: { file: { numLines: 9 } }, text: 'ok' }))

  await $.turn.start({ text: 'read two files', turnId: 't1' })
  await $.tool.call({ tool: 'Read', file_path: 'a.ts', tool_use_id: 'r1' } as never)
  await $.tool.call({ tool: 'Read', file_path: 'b.ts', tool_use_id: 'r2' } as never)
  // A subagent's call is its own, not the main loop's step.
  await $.tool.call({ tool: 'Read', file_path: 'c.ts', tool_use_id: 'r3', agentId: 'x' } as never)

  const ui = await $.ui.mount(PANE)
  // The head card counts the main loop's steps; the timeline has a group for them (8.2, 8.3).
  expect((await ui.find({ type: 'Text', text: /^ {2}2 steps/ }))?.text).toBeDefined()
  expect((await ui.find({ type: 'Text', text: /read a\.ts/ }))?.text).toMatch(/^ {2}read a\.ts · 9 lines +[━╸╺ ┊]+ +✓ +\S+(?: \S+)? ?$/)
  expect(await ui.find({ type: 'Text', text: /c\.ts/ })).toBeUndefined()
  await ui.unmount()

  // A new typed turn starts an empty log: no section until its first step.
  await $.prompt.submit({ text: 'next', wait: false, origin: { kind: 'composer' } })
  await $.turn.start({ text: 'next', turnId: 't2' })
  const fresh = await $.ui.mount(PANE)
  expect(await fresh.find({ type: 'Text', text: /read a\.ts/ })).toBeUndefined()
  expect(await fresh.find({ type: 'Text', text: /Steps, files, sources and agents appear here as Claude works\./ })).toBeDefined()
  await fresh.unmount()
})

test('the rewind check runs at most every 1.5 s, or as often as GHOSTFRAME_REWIND_CHECK_MS says, never under 50 ms', () => {
  expect(isRewindCheckDue(10_000, Number.NEGATIVE_INFINITY, 1_500)).toBe(true)
  expect(isRewindCheckDue(11_499, 10_000, 1_500)).toBe(false)
  expect(isRewindCheckDue(11_500, 10_000, 1_500)).toBe(true)
  expect(isRewindCheckDue(10_049, 10_000, 50)).toBe(false)
  // Unset or empty: 1.5 s.
  expect(rewindIntervalOf(undefined)).toBe(1_500)
  expect(rewindIntervalOf('')).toBe(1_500)
  // Under 50 ms: raised to 50, so no draw ever checks on every frame.
  expect([rewindIntervalOf('0'), rewindIntervalOf('1'), rewindIntervalOf('49')]).toEqual([50, 50, 50])
  // 50 ms or more: as set.
  expect([rewindIntervalOf('50'), rewindIntervalOf('250'), rewindIntervalOf('60000')]).toEqual([50, 250, 60_000])
  // Not a whole number of milliseconds: 1.5 s.
  const invalid = ['-1', '1.5', 'soon', ' 50', '50ms'].map(rewindIntervalOf)
  expect(invalid).toEqual([1_500, 1_500, 1_500, 1_500, 1_500])
})

test('an idle prompt-hint draw asks the engine for neither the clock nor the environment', { options: { cockpit: true } }, async ($, on) => {
  const asked = { clock: 0, env: 0 }
  let isDrawing = false
  on('clock.now', () => {
    if (isDrawing) asked.clock++

    return { value: 1_000_000 }
  })
  on('env.get', () => {
    if (isDrawing) asked.env++

    return { value: undefined }
  })
  holdTimers(on)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.panes', () => ({ value: [{ id: 'cockpit', title: 'cockpit', isShown: true, isFocused: false, isPlaced: true }] }))
  on('ui.log', () => ({ value: undefined }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.messages', () => ({ value: [] }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('agent.list', () => ({ value: [] as never }))
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await (await $.ui.mount(PANE)).unmount()

  const hint = await $.ui.mount({
    plugin: 'ghostframe',
    surface: 'terminal',
    component: 'PromptHint',
    viewport: VIEW,
    props: { isDraft: true, isWorking: false, hint: '? for shortcuts' }
  } as never)
  isDrawing = true
  for (let i = 0; i < 10; i++) await hint.redraw()
  isDrawing = false
  await hint.unmount()

  expect(asked).toEqual({ clock: 0, env: 0 })
})
