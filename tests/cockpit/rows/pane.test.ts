import { expect, test } from 'claude-code/testing'

import { foldGroups, groupsOf, paneResult, titleOf } from '../../../hooks/cockpit/rows/groups'
import type { TimedStep } from '../../../hooks/cockpit/rows/groups'
import { columns, headCard, rulerRows, spread, tabRows, timelineRows, track } from '../../../hooks/cockpit/rows/pane'
import type { Group } from '../../../hooks/cockpit/rows/pane'
import { TOKEN } from '../../../hooks/shared/look/palette'
import type { LogStep } from '../../../types'
import { shown } from '../../support/screens'

const step = (id: string, kind: string, result: string, extra: Partial<LogStep> = {}): LogStep => ({
  id,
  kind,
  subject: id,
  key: `${kind} · · ${id}`,
  result,
  mark: '',
  isRunning: false,
  clock: 0,
  ...extra
})
const timed = (s: LogStep, start: number, end: number | undefined): TimedStep => ({ step: s, start, end })
const text = (parts: readonly { t: string }[]) => parts.map(p => p.t).join('')

test('8.1: `—` when there is no to-do list, `0` when there is nothing yet', () => {
  expect(shown(tabRows('files', { files: 0, sources: 0, todo: undefined, agents: 0 }))[0]).toBe('  TIMELINE   FILES 0   SOURCES 0   TODO —   AGENTS 0')
})

test('6.2: between 63 and 72 columns the track gives first, down to 16 at 64; at 63 it goes', () => {
  expect(columns(72)).toEqual({ label: 32, track: 24, status: 9 })
  expect(columns(66)).toEqual({ label: 32, track: 18, status: 9 })
  expect(columns(64)).toEqual({ label: 32, track: 16, status: 9 })
  expect(columns(63)).toEqual({ label: 49, track: 0, status: 9 })
})

test('8.3: bars on half cells; the now-line in the empty cells while live', () => {
  expect(text(track({ from: 0, to: 5_000, color: TOKEN.barDone }, 40_000, 20))).toBe('━━╸                 ')
  expect(text(track({ from: 9_000, to: 13_000, color: TOKEN.barDone }, 40_000, 20))).toBe('    ╺━╸             ')
  expect(text(track(undefined, 40_000, 20, 19))).toBe('                   ┊')
  expect(text(track({ from: 38_000, to: 40_000, color: TOKEN.accent }, 40_000, 20, 19))).toBe('                   ━')
})

test('8.3: groups from working sentences, their outcome, bar and decisive result', () => {
  const red = step('t1', 'test', '2 of 14 fail', { mark: '✕', key: 'bun · test · hooks/width' })
  const steps = [
    timed(step('r1', 'read', '96 lines'), 0, 1_000),
    timed(red, 1_000, 4_000),
    timed(step('e1', 'edit', '+1 −1'), 5_000, 6_000),
    timed(step('p1', 'shell', 'a1f3c2e', { mark: '↗' }), 7_000, 8_000),
    timed(step('t2', 'test', 'running', { isRunning: true }), 9_000, undefined)
  ]
  const groups = groupsOf(
    steps,
    [
      { text: 'Reproducing the failure.', at: 0 },
      { text: 'Pinning Bun in ci.yml. Then the guard.', at: 2 },
      { text: 'Pushing the fix.', at: 3 },
      { text: 'Running the width tests', at: 4 }
    ],
    12_000,
    new Map([['t1', 'width("e\\u0301") · expected 1, received 2']])
  )

  expect(groups.map(g => [g.glyph, g.title, g.result, g.tone])).toEqual([
    ['failed', 'Reproducing the failure', '2 of 14', 'err'],
    ['ok', 'Pinning Bun in ci.yml', '+1 −1', 'dim'],
    ['shipped', 'Pushing the fix', 'a1f3c2e', 'dim'],
    ['live', 'Running the width tests', 'running', 'accent']
  ])
  expect(groups[0]).toMatchObject({ bar: { from: 0, to: 4_000, color: TOKEN.err }, detail: 'width("e\\u0301") · expected 1, received 2' })
  expect(groups[3]?.bar).toEqual({ from: 9_000, to: 12_000, color: TOKEN.accent })
  expect(titleOf('Hook 3 of 6 · quiet.tsx')).toBe('Hook 3 of 6 · quiet.tsx')
  expect(paneResult('2 of 14 fail')).toBe('2 of 14')
})

test('8.3: folding from the top, never the live group or an open failure; the fold counts its steps', () => {
  const g = (id: string, glyph: Group['glyph']): Group => ({ id, glyph, title: id, bar: { from: 0, to: 1_000, color: TOKEN.barDone }, result: '', tone: 'dim' })
  const groups = [g('a', 'ok'), g('b', 'failed'), g('c', 'ok'), g('d', 'ok'), g('e', 'live')]
  const folded = foldGroups(
    groups,
    4,
    new Map([
      ['a', 100],
      ['c', 114]
    ])
  )

  expect(folded.map(x => [x.glyph, x.title, x.result])).toEqual([
    ['folded', 'Earlier work', '214 steps'],
    ['failed', 'b', ''],
    ['ok', 'd', ''],
    ['live', 'e', '']
  ])
  // The fold keeps its count, all the row says of what it holds; its status is its time alone.
  expect(shown(timelineRows(folded.slice(0, 1), 40_000, 72, true))[0]).toBe('  Earlier work · 214 steps          ━                      ┊         1s')
})

test('8.3: a title drops the answer`s inline markers, as 7.4 does (live check, step 7)', () => {
  expect(titleOf('Repo tiny: `src/width.ts` and one **test** file. Launching three audits.')).toBe('Repo tiny: src/width.ts and one test file')
})

test('5. with a working sentence, the passing rerun of a failure is its own ✓ row, not inside the next group (live, step 1)', () => {
  const step = (id: string, kind: string, subject: string, result: string, mark: '✕' | '✓' | '' | '±', at: number) => ({
    step: { id, kind, subject, key: kind === 'test' ? 'bun · test ·' : `${kind} · · src/width.ts`, result, mark, isRunning: false, clock: at },
    start: at,
    end: at + 500
  })
  const steps = [
    step('t1', 'test', 'bun test', '2 of 3 fail', '✕', 0),
    step('w1', 'write', 'src/width.ts', '+2 −2', '', 1_000),
    step('t2', 'test', 'bun test', '3 pass', '✓', 2_000),
    step('c1', 'shell', 'git commit -m "fix"', 'e59cf61', '±', 3_000)
  ]
  const groups = groupsOf(steps, [{ text: 'Bun built-in matches all three. Fixing.', at: 1 }], 4_000)

  expect(groups.map(g => [g.glyph, g.result])).toEqual([
    ['failed', '2 of 3'],
    ['ok', '+2 −2'],
    ['ok', '3 pass'],
    ['shipped', 'e59cf61']
  ])
  // The rerun's row names its own step, not the sentence that holds it (live, round 6: `✓ Bun's built-in stringWid…`).
  expect(groups[2]?.title).toBe('test bun test')
})

test('round 6, 4. a launch row reads `3 agents launched`; an agent`s time is live while it runs, ok or err once it ends', () => {
  const at = (id: string, start: number, extra: Partial<LogStep> = {}) => ({
    step: step(id, 'agent', '', { subject: '3 launched', ...extra }),
    start,
    end: undefined
  })
  const [launch] = groupsOf([at('l1', 0, { isRunning: true, calls: ['a', 'b', 'c'] })], [], 8_000)
  expect(launch?.title).toBe('3 agents launched')
  const [one] = groupsOf([at('l2', 0, { isRunning: true, subject: '1 launched', calls: ['a'] })], [], 8_000)
  expect(one?.title).toBe('1 agent launched')

  const group: Group = {
    glyph: 'live',
    title: '3 agents launched',
    result: 'running',
    tone: 'accent',
    agents: [
      { name: 'Audit src', isFailed: false, isRunning: true, result: '2s' },
      { name: 'Audit tests', isFailed: false, isRunning: false, result: '3s' },
      { name: 'Audit package.json', isFailed: true, isRunning: false, result: '4s' }
    ]
  }
  const parts = timelineRows([group], 8_000, 72, true).flat()
  const colorOf = (t: string) => parts.find(p => p.t === t)?.color

  expect([colorOf('2s'), colorOf('3s'), colorOf('4s')]).toEqual([TOKEN.accent, TOKEN.ok, TOKEN.err])
})

test('round 6, 7. the ruler: the start label on the track`s first cell, the end label ending on its last, at every pane width', () => {
  const at = (width: number) => {
    const [labels = '', ticks = ''] = rulerRows('10:14:02', '10:31:07', width, 1_025_000).map(row => row.map(p => p.t).join(''))

    return { labels: labels.trim(), from: labels.search(/\S/), to: labels.trimEnd().length - 1, first: ticks.indexOf('┬'), last: ticks.lastIndexOf('┬') }
  }

  for (const width of [72, 66, 64]) {
    const r = at(width)
    const start = 2 + columns(width).label + 2

    expect([r.first, r.last]).toEqual([start, start + columns(width).track - 1])
    // Never past the track's end, and never before its start.
    expect(r.to).toBe(r.last)
    expect(r.from).toBeGreaterThanOrEqual(r.first)
  }

  // 24 and 18 cells hold both whole; 16 only without their seconds.
  expect(at(72)).toMatchObject({ labels: '10:14:02        10:31:07', from: 36 })
  expect(at(66)).toMatchObject({ labels: '10:14:02  10:31:07', from: 36 })
  expect(at(64)).toMatchObject({ labels: '10:14      10:31', from: 36 })
  // Under 64 columns there is no track, so no ruler.
  expect(rulerRows('10:14:02', '10:31:07', 63, 1_025_000)).toEqual([])
})

test('5.7: a label cut to fit keeps at least one space before the column at its right; one that fits is not moved', () => {
  const text = (ps: readonly { t: string }[]) => ps.map(p => p.t).join('')
  const url = { t: 'raw.githubusercontent.com/GoogleChrome/lighthouse/main/readme.md', color: TOKEN.text }
  const state = { t: 'running', color: TOKEN.accent }

  expect(text(spread([url], [state], 40))).toMatch(/… running$/)
  expect(text(spread([url], [state], 40))).toHaveLength(40)
  expect(text(spread([{ t: 'readme.md', color: TOKEN.text }], [state], 40))).toBe(`readme.md${' '.repeat(24)}running`)
  // A label exactly as wide as its room would touch the right side too: it is cut by one cell instead.
  expect(text(spread([{ t: 'x'.repeat(33), color: TOKEN.text }], [state], 40))).toBe(`${'x'.repeat(31)}… running`)
  // A right side that starts with its own padding needs no gap of the left's.
  expect(text(spread([{ t: 'x'.repeat(33), color: TOKEN.text }], [{ t: ' running', color: TOKEN.accent }], 41))).toBe(`${'x'.repeat(33)} running`)
})

test('8.2: a turn with no steps says `no steps` on the stats row, never `0 steps`; a command`s turn reads COMMAND, no number', () => {
  const head = {
    state: 'done' as const,
    turnNo: 1.01,
    range: '10:00:00 → 10:00:02',
    summary: 'Hello, world',
    spark: [0],
    stats: [{ n: 0, word: 'steps' }],
    duration: '2s'
  }
  const rows = shown(headCard(head, 72))

  expect(rows.some(r => /^ {2}no steps\b/.test(r))).toBe(true)
  expect(rows.some(r => /\b0 steps\b/.test(r))).toBe(false)
  expect(rows.some(r => /✓ DONE ▌ {2}COMMAND\b/.test(r))).toBe(true)
  expect(rows.some(r => /TURN|1\.01/.test(r))).toBe(false)
  expect(shown(headCard({ ...head, turnNo: 2 }, 72)).some(r => /✓ DONE ▌ {2}TURN 2\b/.test(r))).toBe(true)
})

test('item 4: a push row says what was pushed, the commit subject (its branch the result); a PR row its title', () => {
  const commit = step('c1', 'shell', 'a1f3c2e', {
    mark: '±',
    subject: 'git commit -m "fix(width): count graphemes"',
    commit: { sha: 'a1f3c2e', subject: 'fix(width): count graphemes' }
  })
  const push = step('p1', 'shell', 'fix/width', { mark: '↗', subject: 'git push -u origin fix/width' })
  const pr = step('g1', 'shell', 'PR #12', { mark: '↗', subject: 'gh pr create --title "Count graphemes, not code units" --body x' })
  const groups = groupsOf(
    [timed(commit, 0, 1_000), timed(push, 2_000, 3_000), timed(pr, 4_000, 5_000)],
    [
      { text: 'The tests pass now.', at: 0 },
      { text: 'The push went through without a hitch.', at: 1 },
      { text: 'Opening the pull request now.', at: 2 }
    ],
    6_000,
    new Map()
  )

  expect(groups.map(g => [g.glyph, g.title, g.result])).toEqual([
    ['shipped', 'fix(width): count graphemes', 'a1f3c2e'],
    ['shipped', 'fix(width): count graphemes', 'fix/width'],
    ['shipped', 'Count graphemes, not code units', 'PR #12']
  ])
})

test('8.2: a stats row short of room drops whole items from its end, never a label alone (live: `36 agents  69  48m 59s`)', () => {
  const head = {
    state: 'live' as const,
    turnNo: 1,
    range: '13:52:36 → now',
    summary: 'Working',
    spark: [0],
    stats: [
      { n: 181, word: 'steps' },
      { n: 7, word: 'fixed' },
      { n: 36, word: 'agents' },
      { n: 69, word: 'files' }
    ],
    duration: '48m 59s'
  }
  const statsAt = (width: number) =>
    shown(headCard(head, width))
      .find(r => /^ {2}\d+ steps/.test(r))
      ?.trimEnd() ?? ''

  expect(statsAt(72)).toBe(`  181 steps    7 fixed    36 agents    69 files${' '.repeat(17)}48m 59s`)
  // Room for three whole items and the time: the fourth goes whole, not its label.
  expect(statsAt(55)).toMatch(/^ {2}181 steps {4}7 fixed {4}36 agents +48m 59s$/)
  expect(statsAt(55)).not.toMatch(/\b69\b/)
  // Room for two: the agents go too (at 44 they still fit, with one space left). The first item stays, whatever the room.
  expect(statsAt(40)).toMatch(/^ {2}181 steps {4}7 fixed +48m 59s$/)
  expect(statsAt(26)).toMatch(/^ {2}181 steps/)
})
