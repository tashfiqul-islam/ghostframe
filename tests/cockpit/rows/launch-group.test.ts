import { expect, test } from 'claude-code/testing'

import { groupsOf } from '../../../hooks/cockpit/rows/groups'
import type { TimedStep } from '../../../hooks/cockpit/rows/groups'
import { timelineRows } from '../../../hooks/cockpit/rows/pane'
import type { Group } from '../../../hooks/cockpit/rows/pane'
import type { LogStep } from '../../../types'

// A launch row and the steps Claude takes while its agents run (8.3). Seen live (Claude Code 2.1.335, two batches of
// background verifiers): the working sentence `Verifiers running (37 of …` titled the launch row and, again, the row of
// the edit that followed it, which read `✓ 1s` under a title that said the verifiers still ran.
const step = (id: string, kind: string, subject: string, result: string, extra: Partial<LogStep> = {}): LogStep => ({
  id,
  kind,
  subject,
  key: `${kind} · · ${subject}`,
  result,
  mark: '',
  isRunning: false,
  clock: 0,
  ...extra
})
const timed = (s: LogStep, start: number, end: number | undefined): TimedStep => ({ step: s, start, end })
const text = (parts: readonly { t: string }[]) => parts.map(p => p.t).join('')

const SENTENCE = 'Verifiers running (37 of 40 checks done).'
const launch = step('l1', 'agent', '3 launched', '', { calls: ['a', 'b', 'c'], ended: [], done: 0, failed: 0, isRunning: false })
const edit = step('e1', 'edit', 'src/width.ts', '+36 −2')

test('8.3: the steps Claude takes after a launch are a row of their own, named by their step: the sentence titles the launch row only', () => {
  const groups = groupsOf([timed(launch, 0, 1_000), timed(edit, 2_000, 3_000)], [{ text: SENTENCE, at: 0 }], 4_000)

  expect(groups.map(g => g.title)).toEqual(['Verifiers running (37 of 40 checks done)', 'edit src/width.ts'])
  expect(groups[1]).toMatchObject({ glyph: 'ok', step: { kind: 'edit', subject: 'src/width.ts' } })
})

test('8.3: a sentence of its own after the launch still titles the steps under it', () => {
  const groups = groupsOf(
    [timed(launch, 0, 1_000), timed(edit, 2_000, 3_000)],
    [
      { text: SENTENCE, at: 0 },
      { text: 'Meanwhile I widen the column.', at: 1 }
    ],
    4_000
  )

  expect(groups.map(g => g.title)).toEqual(['Verifiers running (37 of 40 checks done)', 'Meanwhile I widen the column'])
})

test('8.3: a launch row is live and its time runs to the last agent`s end while any agent runs, whatever its own step took', () => {
  const [row] = groupsOf([timed(launch, 0, 1_000)], [{ text: SENTENCE, at: 0 }], 60_000)
  const running: Group = {
    ...(row as Group),
    agents: [
      { name: 'Verifier v3-01', isFailed: false, isRunning: true, bar: { from: 0, to: 60_000, color: '#000' }, result: '1m 00s' },
      { name: 'Verifier v3-02', isFailed: false, isRunning: false, bar: { from: 0, to: 12_000, color: '#000' }, result: '12s' }
    ]
  }
  const head = text(timelineRows([running], 60_000, 72, true)[0] ?? [])

  expect(head).toMatch(/●\s+1m 00s\s*$/)
  expect(head).not.toMatch(/[✓◇]/)

  const settled: Group = { ...running, agents: (running.agents ?? []).map(a => ({ ...a, isRunning: false })) }

  expect(text(timelineRows([settled], 60_000, 72, true)[0] ?? [])).toMatch(/◇\s+1m 00s\s*$/)
})
