// ghostframe's performance budgets: every number the benchmarks hold it to, each with why it is that number
// (docs/development/performance.md). tools/bench/run.ts checks the harness benchmark against them, tools/bench/live.ts
// the real session, tools/bench/statusline.ts the status line. Change a budget here and nowhere else.

/** One budget: its limit, the unit, why, and the word its measures' short names use (shortName below). */
export type Budget = { limit: number; unit: 'ms' | 'ratio' | '%' | 'MB' | 'min'; why: string; label: string }

/** Every budget's name. */
export type BudgetName =
  | 'keystroke'
  | 'unchangedRow'
  | 'pane'
  | 'eventHook'
  | 'longTurn'
  | 'firstDraw'
  | 'statusline'
  | 'statuslineNode'
  | 'idleCpu'
  | 'memoryGrowth'
  | 'session'
  | 'ciRequired'
  | 'ciTests'
  | 'ciQualityGate'
  | 'ciPerformance'

export const BUDGETS: Readonly<Record<BudgetName, Budget>> = {
  keystroke: {
    label: 'keystroke',
    limit: 2,
    unit: 'ms',
    why: 'One keystroke may cost ghostframe 2 ms of its own work. At 60 Hz a frame is 16.7 ms and Claude Code needs most of it for the composer and the terminal write; 2 ms keeps typing under the ~10 ms where people start to feel echo lag, with room for the engine.'
  },
  unchangedRow: {
    label: 'unchanged',
    limit: 0.5,
    unit: 'ms',
    why: 'A row drawn again with the same id, width and content must come from a cache, never be laid out again. 0.5 ms is a cache lookup and the tree it returns, with no parsing, wrapping or measuring: 35 such rows on a screen stay under one frame budget of 8 ms with room for the pane.'
  },
  pane: {
    label: 'pane draw',
    limit: 8,
    unit: 'ms',
    why: 'The whole pane, drawn once, in 8 ms of own time: half a 60 Hz frame, so the pane and the transcript beside it fit in one frame together.'
  },
  eventHook: {
    label: '',
    limit: 5,
    unit: 'ms',
    why: 'Each turn.step, tool.call and turn.complete hook does at most 5 ms of its own work per call. They run on every streamed piece, every tool call and every turn’s end; 5 ms keeps a burst of 100 calls under half a second, far inside the engine’s 10 s hook budget, and never lets an event queue behind a slow hook.'
  },
  longTurn: {
    label: 'long turn',
    limit: 5,
    unit: 'ms',
    why: 'A tool.call at the end of a 300-call turn, and that turn’s turn.complete, each do at most 5 ms of their own work, as any event hook does: what a call costs must not grow with the turn it is in. A turn of hundreds of steps is ordinary for an agent that reads and edits a codebase, and a cost that grows with the turn makes its end the slowest part of the session.'
  },
  firstDraw: {
    label: 'first draw',
    limit: 300,
    unit: 'ms',
    why: 'From session start to the pane’s first draw within 300 ms, measured from the first prompt the engine draws: under the ~300 ms people read as “instant” for a panel opening beside what they already see.'
  },
  statusline: {
    label: 'status line',
    limit: 50,
    unit: 'ms',
    why: 'One status line run on Bun, process start to the last byte, in 50 ms on Windows, where process start is slowest. Claude Code runs it after each message and on a timer; 50 ms keeps it from ever being seen redrawing late. Bun is the runtime install prefers. CI holds it at 150 ms (CI_HEADROOM, below).'
  },
  statuslineNode: {
    label: 'status line on Node',
    limit: 150,
    unit: 'ms',
    why: 'One status line run on Node, for users without Bun, in 150 ms: Node starts in 35 to 55 ms on Windows against Bun’s 15 to 20, and its runs measured 92 to 99 ms there (docs/development/performance.md). 150 ms still redraws well inside the 300 ms people read as instant. CI holds it at 450 ms (CI_HEADROOM, below).'
  },
  idleCpu: {
    label: 'idle CPU',
    limit: 0.5,
    unit: '%',
    why: 'Idle CPU effectively zero: with nothing changing, ghostframe adds under 0.5% of one core over the ghostframe-off baseline. Any timer that fires while nothing changes shows here.'
  },
  memoryGrowth: {
    label: 'memory growth',
    limit: 20,
    unit: 'MB',
    why: 'Memory flat over 10 minutes: ghostframe adds under 20 MB of growth, minute 1 to minute 10, over the same session with ghostframe off (Claude Code alone grew 24 MB in that window). The first minute is warm-up. A list without a hard limit grows past it.'
  },
  session: {
    label: 'session',
    limit: 1.2,
    unit: 'ratio',
    why: 'The whole session (CPU time and wall time of the same scripted work) within 1.2× of the same session with ghostframe off: ghostframe may cost a fifth on top of Claude Code, never more.'
  },
  ciRequired: {
    label: 'required checks',
    limit: 10,
    unit: 'min',
    why: 'A pull request’s required checks, push to all green, in 10 minutes of wall time: short enough to wait for rather than switch away from. The jobs run side by side, so the slowest one sets it.'
  },
  ciTests: {
    label: 'Test suite',
    limit: 4,
    unit: 'min',
    why: 'Each Test suite job (Ubuntu, Windows, macOS) in 4 minutes: the suite itself takes 2 to 4 on a shared runner, so this is the suite and its setup with nothing else. Its timeout is twice this, so a hang fails fast.'
  },
  ciQualityGate: {
    label: 'Lint, types and format',
    limit: 3,
    unit: 'min',
    why: 'The Lint, types and format job in 3 minutes: types, lint, format, workflows and docs are each seconds; the plugin’s tests run in the Test suite jobs, not again here. Its timeout is twice this.'
  },
  ciPerformance: {
    label: 'Benchmark budgets',
    limit: 10,
    unit: 'min',
    why: 'The Benchmark budgets check in 10 minutes, main’s runs and the pull request’s together: inside the required checks’ 10, side by side with them. That is why it runs the harness alone (the live benchmark runs on main) and Cockpit on alone (only on is budgeted). Its timeout is twice this.'
  }
}

/**
 * What a CI runner gets on top of each time budget while the CI job reports only: GitHub's shared runners are 2 to 4
 * vCPUs, often busy, and 2.0–2.8× slower than the desktop these budgets were set on: the plugin's own suite took
 * 51 s here and 104–144 s on CI run 46048184725 (Ubuntu, macOS, Windows). 3× keeps a run that passes here from failing
 * there on noise alone. Ratios, memory and CPU share are not scaled: each is measured against the same runner's own
 * ghostframe-off run.
 */
export const CI_HEADROOM = 3

/** What a measure's short name is built from: what is timed, the phase or state, a detail, the terminal's width. */
export type NameParts = { subject?: string; phase?: string; detail?: string; columns?: number }

/**
 * A measure's short name, for the pull request comment: the parts, the budget's label among them, joined by ` · `,
 * e.g. "turn.complete · stream · 280 cols" or "status line · cold · 40,000-file repo". Every short name is built
 * here, from the parts a benchmark measured, never cut out of the long measure name.
 * @param budget the measure's budget
 * @param parts what the benchmark measured
 * @returns the short name
 */
export function shortName(budget: BudgetName, parts: NameParts = {}): string {
  return [parts.subject, BUDGETS[budget].label, parts.phase, parts.detail, parts.columns === undefined ? undefined : `${parts.columns} cols`]
    .filter((x): x is string => x !== undefined && x !== '')
    .join(' · ')
}

/**
 * A budget's limit on this machine.
 * @param name the budget
 * @param isCi whether the run is on a CI runner (`CI=true`)
 * @returns the limit, with CI's headroom on time budgets
 */
export function limitOf(name: BudgetName, isCi: boolean): number {
  const b: Budget = BUDGETS[name]

  return isCi && b.unit === 'ms' ? b.limit * CI_HEADROOM : b.limit
}
