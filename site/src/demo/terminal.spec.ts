import { describe, expect, test } from 'bun:test'

import { session } from '../content/session'
import { beats, conversation, html, pane, PANE_COLS, text, type Line } from './terminal'

// The finished turn exactly as Page-1440-a prints it (the demo terminal, data-sec 2): the conversation's 23 lines and
// the Timeline tab's 19. Trailing spaces are the board's.
const boardConversation = [
  ' 10:14:02 ◆  TURN 7  ──────────────────────────────────────────────────────────────────────',
  '          │  ',
  '          │    ❯ the width tests fail on CI but pass locally, find out why and fix it  ',
  '          │  ',
  '       6s ∴  thought   ctrl+o expand',
  '          │  ',
  '          │  CI was on Bun 1.4.1, whose ICU splits a skin-tone modifier into its own',
  '          │  grapheme. The tests and the code were right; the runner was old.',
  '          │  ',
  '          │  What changed',
  '          │  ›  .github/workflows/ci.yml installs Bun from mise.toml',
  '          │  ›  hooks/runtime.ts fails fast when Bun is older than the pin',
  '          │  ',
  '          │    YAML   .github/workflows/ci.yml                      +1 −1     c copy  ',
  '          │     14  14    - uses: oven-sh/setup-bun@v2                               ',
  '          │     15      −   with: { bun-version: latest }                            ',
  '          │         15  +   with: { bun-version-file: mise.toml }                    ',
  '          │  ',
  '          │  Runner                        Bun   Width tests',
  '          │  CI before                   1.4.1   × 2 of 14 fail',
  '          │  CI after                    1.4.4   ✓ 14 pass',
  '          │  ',
  '   2m 44s ✓  DONE   23 steps · 1 fixed · 3 files · 2 sources · ↗ a1f3c2e'
].join('\n')

const boardTimeline = [
  'TIMELINE   FILES 3   SOURCES 2   TODO 5/5   AGENTS 3',
  '━━━━━━━━   ───────   ─────────   ────────   ────────',
  '',
  ' ✓ DONE   TURN 7                          10:14:02 → 10:16:46',
  'Width tests fixed; CI now reads Bun from mise.toml',
  '23 steps    1 fixed    3 agents    3 files              2m 44s',
  '',
  '                             10:14          10:17',
  '× Reproducing the failure    ━━━                        2 of 14',
  '└ width("e\\u0301") · expected 1, received 2',
  '✓ Comparing Bun versions       ━━                 1.4.1 · 1.4.4',
  '◇ Audit tests                    ━━━━━━                   clean',
  '◇ Audit CI setup                 ━━━━━━                  no pin',
  '◇ Audit dependencies             ━━━━━                   1 high',
  '✓ Pinning Bun in ci.yml                ━━━━               +1 −1',
  '✓ Failing fast on old Bun                 ━━━━              +12',
  '✓ Running the width tests                    ━━━        14 pass',
  '↗ Pushing the fix                              ━━       a1f3c2e'
].join('\n')

const cols = (line: string) => line.length

describe('the demo terminal', () => {
  test('prints the conversation as the board does', () => {
    expect(text(conversation(session))).toBe(boardConversation)
  })

  test('prints the Timeline tab as the board does', () => {
    expect(text(pane(session, 'timeline'))).toBe(boardTimeline)
  })

  for (const { id, label, count } of session.pane.tabs) {
    test(`the ${label} tab fits the pane's ${String(PANE_COLS)} columns and underlines itself alone`, () => {
      const lines = text(pane(session, id)).split('\n')
      for (const line of lines) expect(cols(line)).toBeLessThanOrEqual(PANE_COLS)
      // The tab row as the board's, the selected tab drawn ━ under it and the others ─.
      expect(lines[0]).toBe(boardTimeline.split('\n')[0])
      const tab = count ? `${label} ${count}` : label
      const at = lines[0]!.indexOf(tab)
      expect(lines[1]!.slice(at, at + tab.length)).toBe('━'.repeat(tab.length))
      expect(lines[1]!.match(/━/g)?.length).toBe(tab.length)
    })
  }

  test('the Sources, Todo and Agents tabs read the session (cockpit.md 12.24 to 12.26)', () => {
    const sources = text(pane(session, 'sources'))
    for (const row of session.pane.sources.rows) expect(sources).toContain(row.url)
    const todo = text(pane(session, 'todo'))
    expect(todo).toContain(session.pane.todo.done)
    for (const item of session.pane.todo.items) expect(todo).toContain(`✓  ${item.text}`)
    const agents = text(pane(session, 'agents'))
    for (const row of session.pane.agents.rows) expect(agents).toContain(row.last.text)
  })

  test('a run is a span of its tone, its text escaped', () => {
    expect(html([['a < b & c', ['ok bold', '<✓>']]])).toBe('a &lt; b &amp; c<span class="ok bold">&lt;✓&gt;</span>')
  })

  test('a marked row puts its attributes on every run that draws', () => {
    const lines: Line[] = [['  ', 'a', ['ok', '✓']], ['b']]
    expect(html(lines, row => (row === 0 ? ' data-land="1"' : ''))).toBe('  <span data-land="1">a</span><span class="ok" data-land="1">✓</span>\nb')
  })

  // The unlit tab row is a layer over the lit one, drawn from this copy of its text, that fades out as it lights: an
  // opacity crossfade, never a colour animation (DESIGN.md; fix wave item 5).
  test('a lit row carries its own text for the unlit layer, quotes escaped', () => {
    expect(html([['a"b ', ['ok', '<✓>']]], () => ' data-light')).toBe(
      '<span data-light data-unlit="a&quot;b ">a"b </span><span class="ok" data-light data-unlit="&lt;✓&gt;">&lt;✓&gt;</span>'
    )
  })

  test('the turn plays in beats: the conversation after the prompt in order, the steps 1 to 9, the receipt last', () => {
    const { conversation: talk, timeline, last } = beats(session)
    const rows = conversation(session).length
    expect(last).toBe(19)
    expect([0, 1, 2, 3].map(talk)).toEqual(['', '', '', ''])
    expect(talk(4)).toBe(' data-land="1"')
    expect(talk(rows - 1)).toBe(` data-land="${String(last)}"`)
    // The Timeline as the board prints it: the tab row lights and the head card lands with the receipt; the axis is there
    // from the start; each step, with its detail, on its own beat.
    const lines = boardTimeline.split('\n')
    const marks = lines.map((_, row) => timeline(row))
    expect(marks.slice(0, 8)).toEqual([...Array(2).fill(' data-land="19" data-light'), '', ...Array(3).fill(' data-land="19"'), '', ''])
    expect(marks.slice(8)).toEqual(['1', '1', '2', '3', '4', '5', '6', '7', '8', '9'].map(b => ` data-land="${b}"`))
  })
})
