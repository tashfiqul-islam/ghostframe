// The scripted Cockpit session for the live demo, as data: the handoff's build/session.ts. It is the story, so it renders
// inside [data-demo] and may name versions and runtimes.
// Source: docs/design/cockpit.md, screen 12.1 "Idle after a turn" and 12.23 "The Files tab"; the Sources, Todo and
// Agents tabs from screens 12.24, 12.25 and 12.26 (plan ruling 15), shown as this turn ends, so their counts match
// the tab counts above.
// Playback: steps land in order, 40 ms apart, each easing in over 180 ms (motion.css). `at` is the step's
// position on the pane's time axis in cells from the axis start; `len` is its bar length in cells.

export type Glyph = '×' | '✓' | '◇' | '↗'
export interface Step {
  glyph: Glyph
  kind: 'fail' | 'ok' | 'agent' | 'push'
  title: string
  at: number
  len: number
  result: string
  detail?: string
}

export interface Session {
  turn: number
  startedAt: string
  endedAt: string
  duration: string
  prompt: string
  thought: { duration: string; hint: string }
  answer: {
    lead: string
    rest: string
    heading: string
    bullets: string[]
    diff: {
      lang: string
      folder: string
      file: string
      added: number
      removed: number
      lines: { old?: number; new?: number; sign?: '+' | '−'; text: string }[]
    }
    table: { head: string[]; rows: string[][] }
  }
  receipt: { state: string; counts: string }
  pane: {
    tabs: { id: 'timeline' | 'files' | 'sources' | 'todo' | 'agents'; label: string; count?: string }[]
    head: { state: string; summary: string; counts: string[] }
    axis: [string, string]
    steps: Step[]
    files: {
      total: string
      added: number
      removed: number
      note: string
      rows: { folder: string; file: string; added: number; removed?: number; byAgent?: boolean }[]
    }
    sources: { read: string; cited: string; note: string; rows: { mark: string; host: string; title: string; status: number; url: string }[] }
    todo: { done: string; note: string; items: { state: 'done' | 'current' | 'open'; text: string }[] }
    agents: {
      count: string
      state: string
      note: string
      rows: { glyph: Glyph; name: string; steps: string; duration: string; last: { tool: string; text: string; state: string } }[]
    }
  }
  statusLine: { context: number; fiveHour: number; week: number }
}

export const session: Session = {
  turn: 7,
  startedAt: '10:14:02',
  endedAt: '10:16:46',
  duration: '2m 44s',
  prompt: 'the width tests fail on CI but pass locally, find out why and fix it',
  thought: { duration: '6s', hint: 'ctrl+o expand' },
  answer: {
    lead: 'CI was on Bun 1.4.1, whose ICU splits a skin-tone modifier into its own grapheme.',
    rest: 'The tests and the code were right; the runner was old.',
    heading: 'What changed',
    bullets: ['.github/workflows/ci.yml installs Bun from mise.toml', 'hooks/runtime.ts fails fast when Bun is older than the pin'],
    diff: {
      lang: 'YAML',
      folder: '.github/workflows/',
      file: 'ci.yml',
      added: 1,
      removed: 1,
      lines: [
        { old: 14, new: 14, text: '- uses: oven-sh/setup-bun@v2' },
        { old: 15, sign: '−', text: '  with: { bun-version: latest }' },
        { new: 15, sign: '+', text: '  with: { bun-version-file: mise.toml }' }
      ]
    },
    table: {
      head: ['Runner', 'Bun', 'Width tests'],
      rows: [
        ['CI before', '1.4.1', '× 2 of 14 fail'],
        ['CI after', '1.4.4', '✓ 14 pass']
      ]
    }
  },
  receipt: { state: 'DONE', counts: '23 steps · 1 fixed · 3 files · 2 sources · ↗ a1f3c2e' },
  pane: {
    tabs: [
      { id: 'timeline', label: 'TIMELINE' },
      { id: 'files', label: 'FILES', count: '3' },
      { id: 'sources', label: 'SOURCES', count: '2' },
      { id: 'todo', label: 'TODO', count: '5/5' },
      { id: 'agents', label: 'AGENTS', count: '3' }
    ],
    head: { state: 'DONE', summary: 'Width tests fixed; CI now reads Bun from mise.toml', counts: ['23 steps', '1 fixed', '3 agents', '3 files'] },
    axis: ['10:14', '10:17'],
    steps: [
      { glyph: '×', kind: 'fail', title: 'Reproducing the failure', at: 0, len: 3, result: '2 of 14', detail: 'width("e\\u0301") · expected 1, received 2' },
      { glyph: '✓', kind: 'ok', title: 'Comparing Bun versions', at: 2, len: 2, result: '1.4.1 · 1.4.4' },
      { glyph: '◇', kind: 'agent', title: 'Audit tests', at: 4, len: 6, result: 'clean' },
      { glyph: '◇', kind: 'agent', title: 'Audit CI setup', at: 4, len: 6, result: 'no pin' },
      { glyph: '◇', kind: 'agent', title: 'Audit dependencies', at: 4, len: 5, result: '1 high' },
      { glyph: '✓', kind: 'ok', title: 'Pinning Bun in ci.yml', at: 10, len: 4, result: '+1 −1' },
      { glyph: '✓', kind: 'ok', title: 'Failing fast on old Bun', at: 13, len: 4, result: '+12' },
      { glyph: '✓', kind: 'ok', title: 'Running the width tests', at: 16, len: 3, result: '14 pass' },
      { glyph: '↗', kind: 'push', title: 'Pushing the fix', at: 18, len: 2, result: 'a1f3c2e' }
    ],
    files: {
      total: '3 files changed',
      added: 14,
      removed: 1,
      note: 'turn 7 · against the start of the turn',
      rows: [
        { folder: '.github/workflows/', file: 'ci.yml', added: 1, removed: 1 },
        { folder: 'hooks/', file: 'runtime.ts', added: 12 },
        { folder: 'tests/', file: 'width.test.tsx', added: 1, byAgent: true }
      ]
    },
    // 12.24 with the turn's two sources: the cited pages only, so SOURCES 2.
    sources: {
      read: '2 pages read',
      cited: '2 cited',
      note: 'cited pages first, in answer order',
      rows: [
        { mark: '¹', host: 'bun.sh', title: 'Bun v1.4.2', status: 200, url: 'https://bun.sh/blog/bun-v1.4.2' },
        { mark: '²', host: 'github.com', title: 'oven-sh/setup-bun · README', status: 200, url: 'https://github.com/oven-sh/setup-bun' }
      ]
    },
    // 12.25 as the turn ends: TODO 5/5.
    todo: {
      done: '5 of 5 done',
      note: 'turn 7',
      items: [
        { state: 'done', text: 'Reproduce the width failure' },
        { state: 'done', text: 'Compare Bun on CI and locally' },
        { state: 'done', text: 'Find why CI runs Bun 1.4.1' },
        { state: 'done', text: 'Pin Bun in CI' },
        { state: 'done', text: 'Rerun the width tests on CI' }
      ]
    },
    // 12.26 as the turn ends: the three audits of the steps above, done, with their results.
    agents: {
      count: '3 agents',
      state: '3 done',
      note: 'launched together',
      rows: [
        {
          glyph: '◇',
          name: 'Audit tests',
          steps: '9 steps',
          duration: '1m 10s',
          last: { tool: 'shell', text: 'bun test hooks/width --rerun', state: 'clean' }
        },
        {
          glyph: '◇',
          name: 'Audit CI setup',
          steps: '4 steps',
          duration: '58s',
          last: { tool: 'fetch', text: 'docs.github.com/…/setup-bun', state: 'no pin' }
        },
        { glyph: '◇', name: 'Audit dependencies', steps: '6 steps', duration: '1m 02s', last: { tool: 'shell', text: 'npm audit --omit dev', state: '1 high' } }
      ]
    }
  },
  statusLine: { context: 47, fiveHour: 36, week: 8 } // ticks up from the hero's 41 / 34 / 8 while the turn plays
}

/** The sample session the status rails show outside the demo: the hero's rail at rest, the status section's slider start
 * and its line under pressure and the anatomy schematic (the handoff's content.ts `hero.rail` and `sections.status`). */
export const samples = {
  rail: {
    model: 'Opus 5.5',
    effort: 2,
    effortWord: 'medium',
    repo: 'ghostframe',
    branch: 'main',
    dirty: true,
    added: '+9.3k',
    removed: '−524',
    cache: 'cache 52m',
    context: 41,
    fiveHour: 34,
    week: 8,
    fiveHourReset: '2h 10m',
    weekReset: 'Mon',
    fiveHourPace: 46,
    weekPace: 22
  },
  sliderStart: 72,
  // The line under pressure: its PR number, and the 95 of the context tile's "at 95%" note.
  pressure: { context: 88, fiveHour: 91, week: 76, resets: ['', '37m', 'Mon'], pr: 23, contextAt: 95 },
  // The anatomy schematic is drawn with a 72-column pane (content.ts `sections.anatomy.schematic`).
  schematic: { paneCols: 72 }
} as const
