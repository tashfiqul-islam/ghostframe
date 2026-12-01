// The Cockpit features' crops (GLOSSARY: Cockpit features): a cropped piece of the session's real Cockpit output per
// feature, as Page-1440-a and Page-390-a print it. It is the story, so it renders inside [data-demo] and may name
// versions and runtimes (plan ruling 3). Each crop is in words.features.items' order; its callouts are the item's keys
// in order, A first, each on the line it points at (counted from 0).
// A line is a list of runs; a run is plain terminal text, or [tone, text] where the tone names the terminal colour
// (and weight, and the card behind it) that Features.astro draws.

export type Tone =
  | 'machine'
  | 'machine bold'
  | 'machine-dim'
  | 'accent'
  | 'bright'
  | 'bright bold'
  | 'bright card'
  | 'rule'
  | 'spine'
  | 'dim'
  | 'ok'
  | 'ok bold'
  | 'err'
  | 'err bold'
  | 'agent'
  | 'err bold failure'
  | 'err failure'
  | 'failure'
  | 'bright failure'
export type Run = string | readonly [Tone, string]

/**
 * Each class a tone is made of, and the one declaration that draws it: [CSS property, token]. The one source for the
 * crop styles Features.astro and Highlight.astro each write (crop-tones.spec.ts holds both to it).
 */
export const CROP_TONES: Readonly<Record<string, readonly [property: string, token: string]>> = {
  machine: ['color', '--calm'],
  'machine-dim': ['color', '--term-machine-dim'],
  accent: ['color', '--busy-eye'],
  bright: ['color', '--text'],
  rule: ['color', '--line-2'],
  spine: ['color', '--term-spine'],
  dim: ['color', '--text-2'],
  ok: ['color', '--added'],
  err: ['color', '--hot'],
  agent: ['color', '--term-agent'],
  bold: ['font-weight', '--weight-title'],
  card: ['background', '--term-card'],
  failure: ['background', '--term-err-card']
}

export interface Crop {
  lines: readonly (readonly Run[])[]
  /** The line each callout points at, A first. */
  callouts: readonly number[]
  /** At 390 the crop starts after the time gutter (Page-390-a); the docked pane has none. */
  gutter: boolean
}

const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

/**
 * A crop's text as the HTML of one <pre>: each run a span of its tone's classes. Built in script rather than in a
 * template, where a formatter's line breaks would land inside the <pre> (Features.astro, Highlight.astro).
 */
export const cropHtml = (crop: Crop): string =>
  crop.lines.map(line => line.map(run => (typeof run === 'string' ? escape(run) : `<span class="${run[0]}">${escape(run[1])}</span>`)).join('')).join('\n')

const blank = '         '

export const crops: readonly Crop[] = [
  // The turn timeline: the turn header, the collapsed thought, the receipt.
  {
    gutter: true,
    callouts: [0, 3, 5],
    lines: [
      [
        ['machine', ' 10:14:02'],
        ' ',
        ['accent', '◆'],
        '  ',
        ['bright bold', 'TURN 7'],
        '  ',
        ['rule', '───────────────────────────────────────────────────────────']
      ],
      [`${blank} `, ['spine', '│'], '  ', ['bright card', '  ❯ the width tests fail on CI but pass locally, find out why and fix it  ']],
      [`${blank} `, ['spine', '│']],
      [['machine-dim', '       6s'], ' ', ['machine', '∴'], '  ', ['dim', 'thought'], '   ', ['dim', 'ctrl+o expand']],
      [`${blank} `, ['spine', '│'], '  ', ['bright', 'CI was on Bun 1.4.1.'], ' The tests and the code were right; the runner was old.'],
      [
        ['machine-dim', '   2m 44s'],
        ' ',
        ['ok', '✓'],
        '  ',
        ['ok bold', 'DONE'],
        '   ',
        ['machine-dim', '23 steps · 1 fixed · 3 files · 2 sources · ↗ a1f3c2e']
      ]
    ]
  },
  // The docked pane: its Files tab, the turn's totals, the file an agent changed.
  {
    gutter: false,
    callouts: [0, 3, 8],
    lines: [
      [
        ['dim', 'TIMELINE   '],
        ['bright bold', 'FILES 3'],
        ['dim', '   SOURCES 2   TODO 5/5   AGENTS 3']
      ],
      [
        ['rule', '────────   '],
        ['accent', '━━━━━━━'],
        ['rule', '   ─────────   ────────   ────────']
      ],
      [],
      [['bright', '3 files changed'], '                                             ', ['ok', ' +14'], ['err', '   −1']],
      [['dim', 'turn 7 · against the start of the turn']],
      [],
      [['dim', '  .github/workflows/'], ['bright', 'ci.yml'], '                                  ', ['ok', '  +1'], ['err', '   −1']],
      [['dim', '  hooks/'], ['bright', 'runtime.ts'], '                                          ', ['ok', ' +12']],
      [['agent', '◇ '], ['dim', 'tests/'], ['bright', 'width.test.tsx'], '                                      ', ['ok', '  +1']],
      [],
      [
        ['agent', '◇'],
        ['dim', ' changed by an agent']
      ]
    ]
  },
  // Receipts and failure cards: done, failed, what still fails and where, the next step.
  {
    gutter: true,
    callouts: [0, 1, 3, 6],
    lines: [
      [
        ['machine-dim', '   2m 44s'],
        ' ',
        ['ok', '✓'],
        '  ',
        ['ok bold', 'DONE'],
        '     ',
        ['machine-dim', '23 steps · 1 fixed · 3 files · 2 sources · ↗ a1f3c2e']
      ],
      [['machine-dim', '   3m 12s'], ' ', ['err', '×'], '  ', ['err bold', 'FAILED'], '   ', ['machine-dim', '12 steps · 2 still failing · 1 file']],
      [],
      [`${blank} `, ['spine', '│'], '  ', ['err bold failure', '  × 2 still failing                                         windows-latest  ']],
      [`${blank} `, ['spine', '│'], '  ', ['err failure', '  × '], ['failure', 'tests/width.test.tsx:41                         expected 1, received 2  ']],
      [`${blank} `, ['spine', '│'], '  ', ['err failure', '  × '], ['failure', 'tests/width.test.tsx:58                         expected 1, received 2  ']],
      [`${blank} `, ['spine', '│'], '  ', ['bright failure', '  → Next: set LANG=C.UTF-8 in ci.yml, or skip these two on Windows.         ']]
    ]
  },
  // Rewind: the turn landed on, labelled.
  {
    gutter: true,
    callouts: [0],
    lines: [
      [
        ['machine', ' 10:42:19'],
        ' ',
        ['accent', '◆'],
        '  ',
        ['bright bold', 'TURN 7'],
        ['dim', ' · '],
        ['machine bold', 'AFTER REWIND'],
        '  ',
        ['rule', '────────────────────────────────────────────']
      ],
      [`${blank} `, ['spine', '│'], '  ', ['bright card', '  ❯ make the width tests run on Windows too  ']]
    ]
  },
  // Fallback: the whole turn as one node, its failure row, the live step with its tree.
  {
    gutter: true,
    callouts: [0, 2, 5],
    lines: [
      [['machine-dim', '   2m 44s'], ' ', ['agent', '◇'], '  ', ['dim', 'worked'], '   ', ['machine-dim', '23 steps · 3 agents · 1 fixed']],
      [`${blank} `, ['spine', '│']],
      [`${blank} `, ['err', '×'], '  Width tests on Windows   ', ['err', '2 of 14 fail'], '   ', ['machine-dim', '1m 24s']],
      [`${blank} `, ['spine', '│'], '  ', ['spine', '└ '], ['dim', 'width("e\\u0301") · expected 1, received 2']],
      [`${blank} `, ['spine', '┊']],
      [['machine-dim', '   1m 51s'], ' ', ['accent', '●'], '  ', ['bright', 'Retrying with LANG set'], '   ', ['machine-dim', '9 steps']],
      [`${blank} `, ['spine', '├'], '  ', ['dim', '▸ shell  '], 'bun test hooks/width   ', ['accent', 'running']],
      [`${blank} `, ['spine', '└'], '  ', ['dim', '▸ todo   '], 'Writing up the options   ', ['machine-dim', '3 of 4']]
    ]
  }
]
