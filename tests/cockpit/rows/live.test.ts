import { expect, test } from 'claude-code/testing'

import { newLog, newTurn, startStep } from '../../../hooks/cockpit/steps/log'
import { liveArea } from '../../../hooks/cockpit/rows/live'
import { backgroundKey } from '../../../hooks/cockpit/hint'
import type { RosterAgent } from '../../../types'

// The left's live area under decisions A and B (round 5): it draws nothing of its own while the engine's dialog asks
// (the dialog and the pane's pill say NEEDS YOU), nor while only background agents run after the answer (docked the
// pane head says it, with no pane the band above the prompt).
const agent: RosterAgent = {
  id: 'ag-1',
  call: 'c1',
  parent: null,
  name: 'Audit src',
  isBackground: true,
  state: 'running',
  kind: '',
  subject: '',
  steps: 0,
  startedAt: 0,
  endedAt: null,
  subjectAt: 0,
  pending: null
}

for (const isFallback of [false, true]) {
  test(`B. ${isFallback ? 'fallback' : 'docked'}: a permission dialog up, the left draws no NEEDS YOU row`, () => {
    const log = startStep(newTurn(newLog('t1', 0), 't1', 0), { id: 'r1', tool: 'PowerShell', input: { command: 'Remove-Item a.ts' }, at: 1_000 })

    expect(liveArea({ ...log, asking: ['r1'] }, [], [], 5_000, 0, 200, isFallback)).toEqual([])
  })

  test(`A. ${isFallback ? 'fallback' : 'docked'}: Claude answered and agents still run: the left stays quiet`, () => {
    const log = { ...newTurn(newLog('t1', 0), 't1', 0), isTurnRunning: false }

    expect(liveArea(log, [agent, { ...agent, id: 'ag-2' }], [], 5_000, 0, 200, isFallback)).toEqual([])
  })
}

// The engine's `(ctrl+b to run in background)` pill under a running step (its ToolProgress site): Cockpit draws it on
// the live area's step row instead, so nothing sits off the spine (probe of 2026-11-29, approved).
test('7.11: a running step that can go to the background says so on its live row, docked and in fallback', () => {
  const log = startStep(newTurn(newLog('t1', 0), 't1', 0), { id: 'b1', tool: 'Bash', input: { command: 'bun -e "await Bun.sleep(20000)"' }, at: 1_000 })
  const hint = (id: string) => (id === 'b1' ? 'ctrl+b background' : undefined)
  const text = (rows: readonly (readonly { t: string }[])[]) =>
    rows.map(r =>
      r
        .map(p => p.t)
        .join('')
        .trimEnd()
    )

  for (const isFallback of [false, true]) {
    const rows = text(liveArea(log, [], [], 14_000, 0, 200, isFallback, null, hint))

    expect(rows.some(r => /▸ shell {2}bun -e .*running · ctrl\+b background$/.test(r))).toBe(true)
  }
  // With no hint, docked keeps its one live line; fallback its step row as before.
  expect(text(liveArea(log, [], [], 14_000, 0, 200, false, null, () => undefined))).toEqual(text(liveArea(log, [], [], 14_000, 0, 200, false, null)))
  expect(text(liveArea(log, [], [], 14_000, 0, 200, false, null)).some(r => /▸/.test(r))).toBe(false)
  expect(text(liveArea(log, [], [], 14_000, 0, 200, true, null, () => undefined)).some(r => r.endsWith('running'))).toBe(true)
})

test('7.11: the key is read from the engine`s pill, the person`s own binding too', () => {
  expect(backgroundKey('(ctrl+b to run in background)')).toBe('ctrl+b background')
  expect(backgroundKey('(alt+g to run in background)')).toBe('alt+g background')
  expect(backgroundKey('')).toBeUndefined()
})
