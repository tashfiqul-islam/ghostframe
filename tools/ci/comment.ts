// The pull request's one comment (docs/development/ci.md, "What a pull request says"): three lines and a small table,
// rendered from what CI and the Performance check last reported. Each run's upload is untrusted (it came from a job
// that ran the pull request's code), so it is read field by field and every string is escaped before it is shown.
// The comment keeps both reports in a hidden line, so a CI run and a Performance run each update the one comment.
import { BUDGETS } from '../bench/budgets'

/** The comment's first line, which finds it. An older comment starts with the Performance one. */
export const MARKER = '<!-- ghostframe-pr -->'
export const OLD_MARKERS = ['<!-- ghostframe-performance -->'] as const
const STATE = /<!-- ghostframe-state:([A-Za-z0-9+/=]*) -->/

const RATINGS = ['red', 'accepted', 'yellow', 'green'] as const
type Rating = (typeof RATINGS)[number]
const MARK: Readonly<Record<Rating, string>> = { red: '🔴', accepted: '🟠', yellow: '🟡', green: '🟢' }

/** What the CI job reports: the result, each failed job with its local command, the areas, and the jobs. */
export type CiData = { passed: boolean; failed: { name: string; local?: string }[]; areas: string[]; ran: string[]; skipped: string[] }
/** One of the biggest moves, as compare.ts writes it (perfSummaryOf). */
export type Move = { short: string; rating: Rating; main: number; pr: number; unit: string; change: number; limit: number; quantile: number }
/** What the Performance check reports: nothing measured, or the counts and the biggest moves. */
export type PerfData =
  | { measured: false }
  | { measured: true; counts: Record<Rating, number>; moves: Move[]; runs: number; seconds?: number; reportUrl: string }
export type State = { ci?: CiData; performance?: PerfData }

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const field = (v: unknown, key: string): unknown => (isRecord(v) ? v[key] : undefined)
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
const str = (v: unknown, max = 80): string | undefined => (typeof v === 'string' && v.length > 0 && v.length <= max ? v : undefined)
const strings = (v: unknown): string[] | undefined => {
  if (!Array.isArray(v) || v.length > 40) return undefined
  const out = v.map(x => str(x))

  return out.every((x): x is string => x !== undefined) ? out : undefined
}
const rating = (v: unknown): Rating | undefined => RATINGS.find(r => r === v)
const UNITS = new Set<string>(Object.values(BUDGETS).map(b => b.unit))

/**
 * Text from an upload, safe in a table cell: no Markdown, HTML, links, mentions or line breaks of its own.
 * @param s the text
 * @returns it escaped
 */
export const cell = (s: string): string =>
  s
    .replace(/[\r\n]+/g, ' ')
    .replace(/[\\`*_[\]()<>|#!~]/g, c => `\\${c}`)
    .replace(/@/g, '@\u200b')

/**
 * The CI job's upload, read without trusting it.
 * @param v the parsed upload
 * @returns its data, or undefined when it is not one
 */
export function ciDataOf(v: unknown): CiData | undefined {
  const passed = field(v, 'passed')
  const areas = strings(field(v, 'areas'))
  const ran = strings(field(v, 'ran'))
  const skipped = strings(field(v, 'skipped'))
  const failedRaw = field(v, 'failed')

  if (typeof passed !== 'boolean' || areas === undefined || ran === undefined || skipped === undefined || !Array.isArray(failedRaw) || failedRaw.length > 20)
    return undefined
  const failed = failedRaw.map(f => ({ name: str(field(f, 'name')), local: str(field(f, 'local'), 120) }))

  if (!failed.every(f => f.name !== undefined)) return undefined

  return { passed, failed: failed.map(f => ({ name: f.name ?? '', ...(f.local === undefined ? {} : { local: f.local }) })), areas, ran, skipped }
}

/**
 * The Performance check's upload (compare.ts's perf.json, or the not-measured marker), read without trusting it.
 * @param v the parsed upload
 * @param reportUrl where the full report is (the bot's check run, else the Performance run's summary)
 * @returns its data, or undefined when it is not one
 */
export function perfDataOf(v: unknown, reportUrl: string): PerfData | undefined {
  if (field(v, 'notMeasured') === true || field(v, 'measured') === false) return { measured: false }
  const countsRaw = field(v, 'counts')
  const counts = Object.fromEntries(RATINGS.map(r => [r, num(field(countsRaw, r))]))
  const movesRaw = field(v, 'moves')
  const runs = num(field(v, 'runs'))
  const seconds = num(field(v, 'seconds'))

  if (!RATINGS.every(r => counts[r] !== undefined) || !Array.isArray(movesRaw) || movesRaw.length > 60 || runs === undefined) return undefined
  const moves = movesRaw.map((m): Move | undefined => {
    const short = str(field(m, 'short'), 120)
    const r = rating(field(m, 'rating'))
    const unit = field(m, 'unit')
    const values = ['main', 'pr', 'change', 'limit', 'quantile'].map(k => num(field(m, k)))
    const [main, pr, change, limit, quantile] = values

    if (short === undefined || r === undefined || typeof unit !== 'string' || !UNITS.has(unit) || values.some(x => x === undefined)) return undefined

    return { short, rating: r, main: main ?? 0, pr: pr ?? 0, unit, change: change ?? 0, limit: limit ?? 0, quantile: quantile ?? 0.95 }
  })

  if (!moves.every((m): m is Move => m !== undefined)) return undefined

  return {
    measured: true,
    counts: { red: counts['red'] ?? 0, accepted: counts['accepted'] ?? 0, yellow: counts['yellow'] ?? 0, green: counts['green'] ?? 0 },
    moves,
    runs,
    ...(seconds === undefined ? {} : { seconds }),
    reportUrl
  }
}

/**
 * The state the comment keeps, read back from it (it is the bot's own, and still read without trusting it).
 * @param comment the comment as it is, or undefined when there is none
 * @returns the reports it holds
 */
export function stateOf(comment: string | undefined): State {
  const m = comment === undefined ? null : STATE.exec(comment)

  if (m?.[1] === undefined) return {}
  let parsed: unknown

  try {
    parsed = JSON.parse(Buffer.from(m[1], 'base64').toString('utf8'))
  } catch {
    return {} // a comment edited by hand: start again from this run's report
  }
  const ci = ciDataOf(field(parsed, 'ci'))
  const perfRaw = field(parsed, 'performance')
  const performance = perfDataOf(perfRaw, str(field(perfRaw, 'reportUrl'), 300) ?? '')

  return { ...(ci === undefined ? {} : { ci }), ...(performance === undefined ? {} : { performance }) }
}

const fmt = (n: number): string => (Number.isInteger(n) ? String(n) : Math.abs(n) >= 100 ? n.toFixed(0) : Math.abs(n) >= 10 ? n.toFixed(1) : n.toFixed(2))
const unitOf = (u: string): string => (u === 'ratio' ? '×' : u === '%' ? '%' : ` ${u}`)
const signed = (p: number): string => (p > 0 ? `+${p}%` : p < 0 ? `−${-p}%` : '0%')
const seconds = (s: number): string => (s >= 60 ? `${Math.floor(s / 60)}m ${Math.round(s % 60)}s` : `${Math.round(s)}s`)
const link = (url: string): boolean => /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/[\w./#?=&%-]*$/.test(url)

/**
 * The comment: CI and Performance in one line, the areas and jobs in another, the biggest moves, and where the full
 * report is. A report not in yet reads as running.
 * @param state what CI and the Performance check last reported
 * @param repoUrl the repository's address, for the link to how a measure is rated
 * @returns the comment's Markdown, its marker first and its state last
 */
export function render(state: State, repoUrl: string): string {
  const { ci, performance: perf } = state
  const ciLine =
    ci === undefined
      ? '⏳ running'
      : ci.passed
        ? '✅ passed'
        : `❌ failed: ${ci.failed.map(f => (f.local === undefined ? cell(f.name) : `${cell(f.name)} (\`${f.local.replace(/`/g, "'")}\`)`)).join(', ')}`
  const perfLine =
    perf === undefined
      ? '⏳ running'
      : !perf.measured
        ? 'not measured'
        : RATINGS.filter(r => perf.counts[r] > 0 || r === 'green')
            .map(r => `${MARK[r]} ${perf.counts[r]} ${r}`)
            .join(' · ')
  const lines = [MARKER, `**Merge gate** ${ciLine} · **Benchmark budgets** ${perfLine}`]

  if (ci !== undefined) {
    lines.push(
      `**Areas** ${ci.areas.map(cell).join(', ') || 'none'} · **Ran** ${ci.ran.map(cell).join(', ')} · **Skipped** ${ci.skipped.map(cell).join(', ') || 'none'}`
    )
  }
  if (perf?.measured === true && perf.moves.length > 0) {
    lines.push(
      '',
      '**Biggest moves**',
      '',
      '| Measure | main → PR | Change | Limit |',
      '| --- | ---: | ---: | ---: |',
      ...perf.moves.map(m => {
        const u = unitOf(m.unit)

        return `| ${m.rating === 'green' ? '' : `${MARK[m.rating]} `}${cell(m.short)} | ${fmt(m.main)} → ${fmt(m.pr)}${u} | ${signed(m.change)} | ${fmt(m.limit)}${u} p${Math.round(m.quantile * 100)} |`
      })
    )
  }
  if (perf?.measured === true) {
    const report = link(perf.reportUrl) ? `[Full report](${perf.reportUrl})` : 'Full report: the PERF run'
    const rated = `${repoUrl}/blob/main/docs/development/performance.md#how-a-measure-taken-from-samples-is-compared`

    lines.push('', `${report} · ${perf.seconds === undefined ? '' : `${seconds(perf.seconds)} · `}${perf.runs} runs each · [how it's rated](${rated})`)
  }
  lines.push(`<!-- ghostframe-state:${Buffer.from(JSON.stringify(state)).toString('base64')} -->`)

  return lines.join('\n')
}

/** The module's own checks, run by `bun tools/ci/ci.ts --self-test`. */
export function selfTest(eq: (a: unknown, b: unknown, what: string) => void): void {
  const repo = 'https://github.com/o/r'
  const ci: CiData = {
    passed: true,
    failed: [],
    areas: ['plugin', 'perf'],
    ran: ['Lint, types and format', 'Test suite', 'Benchmark budgets'],
    skipped: ['Docs and links', 'Repo settings']
  }
  const moves = [
    { short: 'turn.complete · stream · 280 cols', rating: 'yellow', main: 6.07, pr: 7.1, unit: 'ms', change: 17, limit: 45, quantile: 0.95 },
    { short: 'status line · cold · this repo', rating: 'green', main: 24.2, pr: 23.9, unit: 'ms', change: -1, limit: 150, quantile: 0.5 }
  ]
  const perf = perfDataOf({ counts: { red: 0, accepted: 0, yellow: 1, green: 31 }, moves, runs: 3, seconds: 292 }, `${repo}/runs/9`)

  eq(perf?.measured, true, 'perf: a summary reads')
  const both = render({ ci, ...(perf === undefined ? {} : { performance: perf }) }, repo)
  const shown = both.split('\n')

  eq(shown[0], MARKER, 'comment: its marker first')
  eq(shown[1], '**Merge gate** ✅ passed · **Benchmark budgets** 🟡 1 yellow · 🟢 31 green', 'comment: one line for CI and Performance, with counts')
  eq(
    shown[2],
    '**Areas** plugin, perf · **Ran** Lint, types and format, Test suite, Benchmark budgets · **Skipped** Docs and links, Repo settings',
    'comment: one line for areas and jobs'
  )
  eq(
    both.includes('| 🟡 turn.complete · stream · 280 cols | 6.07 → 7.10 ms | +17% | 45 ms p95 |'),
    true,
    'comment: a yellow move, units, whole percent, the limit'
  )
  eq(both.includes('| status line · cold · this repo | 24.2 → 23.9 ms | −1% | 150 ms p50 |'), true, 'comment: a p50 measure')
  eq(
    both.includes(`[Full report](${repo}/runs/9) · 4m 52s · 3 runs each · [how it's rated](${repo}/blob/main/docs/development/performance.md#`),
    true,
    'comment: the footer'
  )
  eq(stateOf(both), { ci, performance: perf }, 'state: read back as written')
  eq(
    render({ ...stateOf(both), ci: { ...ci, passed: false, failed: [{ name: 'Lint, types and format', local: 'mise run ci:run -- check' }] } }, repo)
      .split('\n')[1]
      ?.startsWith('**Merge gate** ❌ failed: Lint, types and format (`mise run ci:run -- check`) · **Benchmark budgets** 🟡'),
    true,
    'comment: a failure and its command, Performance kept'
  )
  eq(
    render({ performance: { measured: false } }, repo).split('\n')[1],
    '**Merge gate** ⏳ running · **Benchmark budgets** not measured',
    'comment: docs only, CI not in yet'
  )
  eq(perfDataOf({ notMeasured: true }, ''), { measured: false }, 'perf: the not-measured marker')
  eq(perfDataOf({ counts: { red: 0 }, moves: [], runs: 3 }, ''), undefined, 'perf: a summary missing counts is refused')
  eq(
    perfDataOf({ counts: { red: 0, accepted: 0, yellow: 0, green: 1 }, moves: [{ ...moves[0], unit: 'parsecs' }], runs: 3 }, ''),
    undefined,
    'perf: an unknown unit is refused'
  )
  eq(ciDataOf({ passed: 'yes', failed: [], areas: [], ran: [], skipped: [] }), undefined, 'ci: a wrong shape is refused')
  eq(
    cell('[x](https://evil) <b>@team</b> | `y`'),
    '\\[x\\]\\(https://evil\\) \\<b\\>@\u200bteam\\</b\\> \\| \\`y\\`',
    'cell: no links, HTML, mentions or table breaks'
  )
  if (perf?.measured === true) {
    eq(render({ performance: { ...perf, reportUrl: 'javascript:alert(1)' } }, repo).includes('[Full report](javascript'), false, 'comment: only a GitHub link')
  }
  eq(stateOf('<!-- ghostframe-state:!!! -->'), {}, 'state: a broken one starts again')
}
