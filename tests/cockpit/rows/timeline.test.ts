import { expect, test } from 'claude-code/testing'

import { columns, rulerRows, timelineRows } from '../../../hooks/cockpit/rows/pane'
import type { AgentBar, Group } from '../../../hooks/cockpit/rows/pane'
import { TOKEN } from '../../../hooks/shared/look/palette'
import { widthOf } from '../../../hooks/shared/look/width'

// The timeline as a tree (6.2, 8.3): the label takes what the track and the status column leave, measured from the
// pane's columns; the track is 24 cells at 72, 28 from 76, and goes under 64; the status is the outcome glyph and time.
const LONG = "Before measuring, two things need checking: the repo's untracked files and the git calls"
const BRANCH = 'docs/readme-better-screenshots'
const text = (row: readonly { t: string }[]) => row.map(p => p.t).join('')

const group = (over: Partial<Group> = {}): Group => ({
  glyph: 'ok',
  title: LONG,
  bar: { from: 0, to: 67_000, color: TOKEN.barDone },
  result: '96 lines',
  tone: 'dim',
  ...over
})
const agent = (over: Partial<AgentBar> = {}): AgentBar => ({
  name: 'Impeccable critique A: layout and spacing',
  isFailed: false,
  isRunning: true,
  bar: { from: 180_000, to: 760_000, color: TOKEN.agent },
  result: '9m 34s',
  steps: 7,
  sub: { glyph: 'current', kind: 'read', subject: 'docs/design/website/composites/round-2/critique-layout-and-spacing.md', result: 'running', tone: 'accent' },
  ...over
})

test('6.2: the label takes what the track and the status leave; the track is 24 at 72, 28 from 76, none under 64', () => {
  expect(columns(40)).toEqual({ label: 26, track: 0, status: 9 })
  expect(columns(56)).toEqual({ label: 42, track: 0, status: 9 })
  expect(columns(64)).toEqual({ label: 32, track: 16, status: 9 })
  expect(columns(72)).toEqual({ label: 32, track: 24, status: 9 })
  expect(columns(96)).toEqual({ label: 52, track: 28, status: 9 })
})

for (const width of [72, 96, 56, 40]) {
  const { label, track } = columns(width)
  const trackAt = 2 + label + 2

  test(`8.3, ${width} columns: every row is the pane's width; the label from cell 2, then the track, then the status`, () => {
    const launch = group({
      title: 'Auditing in parallel',
      result: '2 agents',
      agents: [agent(), agent({ name: 'Audit tests', steps: 5, isRunning: false, result: '1m 10s' })]
    })
    const rows = timelineRows([group(), launch], 760_000, width, false).map(text)

    expect(rows.every(r => widthOf(r) === width)).toBe(true)
    // The status column: the glyph 10 cells from the end, the time ending a cell before it.
    expect(rows[0]?.slice(-10)).toBe('✓  1m 07s ')
    expect(rows[0]?.slice(2, 2 + label).trimEnd()).toMatch(/^Before measur.*… · 96 lines$/)
    if (track > 0) expect(rows[0]?.slice(trackAt, trackAt + 1)).toBe('━')
    else expect(rows[0]).not.toContain('━')
  })

  test(`8.3, ${width} columns: the ruler sits over the track, only its two ends labelled; none without a track`, () => {
    const ruler = rulerRows('10:14:02', 'now', width, 760_000).map(text)

    if (track === 0) {
      expect(ruler).toEqual([])
      return
    }
    expect(ruler[1]?.indexOf('┬')).toBe(trackAt)
    expect(ruler[1]?.trimEnd().length).toBe(trackAt + track)
    expect(ruler[0]?.trim()).toMatch(/^10:14(:02)? +now$/)
    // A tick every 2 minutes on a 12m 40s turn: 0, 2m … 10m, and the last cell, where 12m falls too.
    expect((ruler[1] ?? '').split('┬')).toHaveLength(8)
  })

  test(`8.3, ${width} columns: a top-level row says no step count; a result it adds stays, cut in the middle`, () => {
    const [counted] = timelineRows([group({ title: 'Reading the width code', result: '3 steps' })], 760_000, width, false).map(text)
    const [pushed] = timelineRows([group({ title: 'Pushing', result: BRANCH, glyph: 'shipped' })], 760_000, width, false).map(text)

    expect(counted).not.toContain('steps')
    expect(pushed).toMatch(/Pushing · docs\/r.*….*shots/)
  })

  test(`8.3, ${width} columns: an agent row keeps its step count; its earlier steps fold to +n steps above its running one`, () => {
    const rows = timelineRows([group({ title: 'Auditing in parallel', result: '2 agents', glyph: 'live', agents: [agent()] })], 760_000, width, true).map(text)

    expect(rows[1]).toMatch(/^ {2}└─ ◇ Impeccable.* · 7 steps/)
    expect(rows[1]?.slice(-10)).toBe('●  9m 34s ')
    expect(rows[2]).toMatch(/^ {5}├─ \+6 steps/)
    expect(rows[3]).toMatch(/^ {5}└─ read {2}docs\/.*\.md/)
    expect(rows[3]?.slice(-10)).toBe('▸ running ')
  })

  test(`8.3, ${width} columns: the selected row shows its whole label, wrapped under the label column`, () => {
    const rows = timelineRows([group({ isSelected: true })], 760_000, width, false).map(text)
    const words = rows.map(r => r.slice(2, 2 + label).trim()).join(' ')

    expect(rows.every(r => widthOf(r) === width)).toBe(true)
    expect(rows.every(r => r.startsWith('▐'))).toBe(true)
    expect(rows.join('')).not.toContain('…')
    expect(words).toBe(LONG)
  })
}

test('8.3: a group the person stopped reads ◼, as the receipt does, never ✓', () => {
  const [row] = timelineRows([group({ glyph: 'interrupted', title: 'Running the slow suite', result: 'interrupted' })], 760_000, 72, false).map(text)

  expect(row?.slice(-10, -9)).toBe('◼')
})

test('8.3: an agent that reported says `reported`, nothing folded above it: its row has its step count', () => {
  const done = agent({
    isRunning: false,
    result: '1m 10s',
    steps: 4,
    sub: { glyph: 'ok', kind: 'reported', subject: '· 4 steps', result: 'done', tone: 'dim' }
  })
  const rows = timelineRows([group({ title: 'Auditing', result: '1 agent', agents: [done] })], 760_000, 72, false).map(text)

  expect(rows[1]).toMatch(/└─ ◇ Impeccable.* · 4 steps/)
  expect(rows[2]).toMatch(/^ {5}└─ reported +✓ +done $/)
  expect(rows).toHaveLength(3)
})
