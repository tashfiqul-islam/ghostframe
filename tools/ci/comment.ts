// The pull request's one comment (docs/development/ci.md, "What a pull request says"): a heading with the verdicts, a
// few short blocks and a small table, rendered from what CI and the Performance check last reported. Each run's upload is untrusted (it came from a job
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

/**
 * What the CI job reports: the result, each failed job with its local command, the areas, the jobs, and the files
 * that made everything run (absent in a report from before them).
 */
export type CiData = { passed: boolean; failed: { name: string; local?: string }[]; areas: string[]; ran: string[]; skipped: string[]; shared?: string[] }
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
const strings = (v: unknown, max = 80): string[] | undefined => {
  if (!Array.isArray(v) || v.length > 40) return undefined
  const out = v.map(x => str(x, max))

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
  const sharedRaw = field(v, 'shared')
  const shared = sharedRaw === undefined ? undefined : strings(sharedRaw, 300)
  const failedRaw = field(v, 'failed')

  if (typeof passed !== 'boolean' || areas === undefined || ran === undefined || skipped === undefined || !Array.isArray(failedRaw) || failedRaw.length > 20)
    return undefined
  const failed = failedRaw.map(f => ({ name: str(field(f, 'name')), local: str(field(f, 'local'), 120) }))

  if (!failed.every(f => f.name !== undefined) || (sharedRaw !== undefined && shared === undefined)) return undefined

  return {
    passed,
    failed: failed.map(f => ({ name: f.name ?? '', ...(f.local === undefined ? {} : { local: f.local }) })),
    areas,
    ran,
    skipped,
    ...(shared === undefined ? {} : { shared })
  }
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

// An area (tools/ci/map.ts) in the words a reader uses; `all` is the shared setup that runs everything.
const AREA_WORDS: Readonly<Record<string, string>> = {
  plugin: 'plugin',
  statusline: 'status line',
  tests: 'tests',
  perf: 'performance',
  tools: 'tools',
  site: 'website',
  docs: 'docs',
  readme: 'README',
  settings: 'settings',
  'ci-workflow': 'workflows',
  workflows: 'workflows',
  nightly: 'nightly benchmarks',
  all: 'shared setup'
}

/**
 * The areas a change touched, in plain words, each once, in the map's order of areas.
 * @param areas the map's area ids
 * @returns the words
 */
export const areaWords = (areas: readonly string[]): string[] => [...new Set(areas.map(a => AREA_WORDS[a] ?? 'other files'))]

/** The heading's verdict on CI. */
function ciVerdict(ci: CiData | undefined): string {
  if (ci === undefined) return '⏳ Merge gate running'
  if (ci.passed) return '✅ Merge gate passed'

  return `❌ Merge gate failed: ${ci.failed.map(f => (f.local === undefined ? cell(f.name) : `${cell(f.name)} (\`${f.local.replace(/`/g, "'").replace(/[\r\n]+/g, ' ')}\`)`)).join(', ')}`
}

/** The heading's verdict on the budgets: the worst rating's mark, then each rating's count. */
function perfVerdict(perf: PerfData | undefined): string {
  if (perf === undefined) return '⏳ Benchmark budgets running'
  if (!perf.measured) return 'Benchmark budgets not measured'
  const shown = RATINGS.filter(r => perf.counts[r] > 0)
  const worst = shown[0] ?? 'green'

  return `${MARK[worst]} ${(shown.length === 0 ? (['green'] as const) : shown).map(r => `${perf.counts[r]} ${r}`).join(', ')}`
}

/** What ran: everything, and the shared files that made it so; else each job that ran. */
function ranLines(ci: CiData): string[] {
  const shared = ci.shared ?? []

  if (ci.skipped.length === 0 && shared.length > 0) {
    return [`**Ran:** everything, because a shared file changed: ${shared.map(f => `\`${f.replace(/`/g, "'").replace(/[\r\n]+/g, ' ')}\``).join(', ')}`]
  }

  return [`**Ran:** ${ci.ran.map(cell).join(', ') || 'nothing'}`, ...(ci.skipped.length === 0 ? [] : ['', `**Skipped:** ${ci.skipped.map(cell).join(', ')}`])]
}

/** The biggest moves, red and yellow first, then by the size of the change. */
const sortedMoves = (moves: readonly Move[]): Move[] =>
  moves.toSorted((a, b) => RATINGS.indexOf(a.rating) - RATINGS.indexOf(b.rating) || Math.abs(b.change) - Math.abs(a.change))

/**
 * The comment: a heading with both verdicts, what changed, what ran (and skipped), the biggest moves, and where the
 * full report is, each block apart. A report not in yet reads as running.
 * @param state what CI and the Performance check last reported
 * @param repoUrl the repository's address, for the link to how a measure is rated
 * @returns the comment's Markdown, its marker first and its state last
 */
export function render(state: State, repoUrl: string): string {
  const { ci, performance: perf } = state
  const blocks: string[][] = [[`### ${ciVerdict(ci)} · ${perfVerdict(perf)}`]]

  if (ci !== undefined) {
    blocks.push([`**Changed:** ${areaWords(ci.areas).join(', ') || 'nothing'}`], ranLines(ci))
  }
  if (perf?.measured === true && perf.moves.length > 0) {
    blocks.push(
      ['#### Biggest moves'],
      [
        '| | Measure | main → PR | Change | Limit |',
        '| --- | --- | ---: | ---: | ---: |',
        ...sortedMoves(perf.moves).map(m => {
          const u = unitOf(m.unit)

          return `| ${m.rating === 'green' ? '' : MARK[m.rating]} | ${cell(m.short)} | ${fmt(m.main)} → ${fmt(m.pr)}${u} | ${signed(m.change)} | ${fmt(m.limit)}${u} p${Math.round(m.quantile * 100)} |`
        })
      ]
    )
  }
  if (perf?.measured === true) {
    const report = link(perf.reportUrl) ? `[Full report](${perf.reportUrl})` : 'Full report: the PERF run'
    const rated = `${repoUrl}/blob/main/docs/development/performance.md#how-a-measure-taken-from-samples-is-compared`
    const time = perf.seconds === undefined ? '' : ` · checked in ${seconds(perf.seconds)}`

    blocks.push([`<sub>${report}${time} · ${perf.runs} runs each · [how it's rated](${rated})</sub>`])
  }

  return [MARKER, blocks.map(b => b.join('\n')).join('\n\n'), `<!-- ghostframe-state:${Buffer.from(JSON.stringify(state)).toString('base64')} -->`].join('\n')
}

/** The module's own checks, run by `bun tools/ci/ci.ts --self-test`. */
export function selfTest(eq: (a: unknown, b: unknown, what: string) => void): void {
  const repo = 'https://github.com/o/r'
  const ci: CiData = {
    passed: true,
    failed: [],
    areas: ['plugin', 'perf', 'ci-workflow', 'workflows'],
    ran: ['Lint, types and format', 'Test suite', 'Benchmark budgets'],
    skipped: ['Docs and links', 'Repo settings'],
    shared: []
  }
  const moves = [
    { short: 'status line · cold · this repo', rating: 'green', main: 24.2, pr: 23.9, unit: 'ms', change: -1, limit: 150, quantile: 0.5 },
    { short: 'tool.call at call 300 · long turn · 280 cols', rating: 'green', main: 14.3, pr: 5.74, unit: 'ms', change: -60, limit: 15, quantile: 0.95 },
    { short: 'turn.complete · stream · 280 cols', rating: 'yellow', main: 6.07, pr: 7.1, unit: 'ms', change: 17, limit: 45, quantile: 0.95 }
  ]
  const perf = perfDataOf({ counts: { red: 0, accepted: 0, yellow: 1, green: 31 }, moves, runs: 3, seconds: 292 }, `${repo}/runs/9`)

  eq(perf?.measured, true, 'perf: a summary reads')
  const both = render({ ci, ...(perf === undefined ? {} : { performance: perf }) }, repo)
  const blocks = both.split('\n\n')

  eq(both.split('\n')[0], MARKER, 'comment: its marker first')
  eq(blocks[0]?.split('\n')[1], '### ✅ Merge gate passed · 🟡 1 yellow, 31 green', 'comment: the heading, both verdicts')
  eq(blocks[1], '**Changed:** plugin, performance, workflows', 'comment: the areas in plain words, each once')
  eq(blocks[2], '**Ran:** Lint, types and format, Test suite, Benchmark budgets', 'comment: what ran')
  eq(blocks[3], '**Skipped:** Docs and links, Repo settings', 'comment: what skipped, a block of its own')
  eq(blocks[4], '#### Biggest moves', 'comment: the moves heading')
  eq(
    blocks[5]?.split('\n').slice(2),
    [
      '| 🟡 | turn.complete · stream · 280 cols | 6.07 → 7.10 ms | +17% | 45 ms p95 |',
      '|  | tool.call at call 300 · long turn · 280 cols | 14.3 → 5.74 ms | −60% | 15 ms p95 |',
      '|  | status line · cold · this repo | 24.2 → 23.9 ms | −1% | 150 ms p50 |'
    ],
    'comment: the moves, yellow first, then by the size of the change; the mark in its own column'
  )
  eq(
    blocks[6]?.startsWith(`<sub>[Full report](${repo}/runs/9) · checked in 4m 52s · 3 runs each · [how it's rated](${repo}/blob/main/docs/`),
    true,
    'comment: the footer, small'
  )
  eq(stateOf(both), { ci, performance: perf }, 'state: read back as written')

  const everything = render({ ci: { ...ci, areas: ['all', 'docs'], ran: ['Lint, types and format'], skipped: [], shared: ['mise.toml'] } }, repo).split('\n\n')
  eq(everything[1], '**Changed:** shared setup, docs', 'comment: a shared file, in plain words')
  eq(everything[2]?.split('\n')[0], '**Ran:** everything, because a shared file changed: `mise.toml`', 'comment: everything, and the file that made it so')
  eq(
    everything.some(b => b.startsWith('**Skipped:**')),
    false,
    'comment: no skipped line when nothing skipped'
  )

  eq(
    render({ ...stateOf(both), ci: { ...ci, passed: false, failed: [{ name: 'Lint, types and format', local: 'mise run ci:run -- check' }] } }, repo)
      .split('\n')[1]
      ?.startsWith('### ❌ Merge gate failed: Lint, types and format (`mise run ci:run -- check`) · 🟡'),
    true,
    'comment: a failure and its command, Performance kept'
  )
  eq(
    render({ performance: { measured: false } }, repo).split('\n')[1],
    '### ⏳ Merge gate running · Benchmark budgets not measured',
    'comment: docs only, CI not in yet'
  )
  // A comment's state from before `shared` reads as it was.
  const { shared: _, ...older } = ci
  eq(ciDataOf(older), { ...older }, 'ci: a report from before shared files reads')
  eq(perfDataOf({ notMeasured: true }, ''), { measured: false }, 'perf: the not-measured marker')
  eq(perfDataOf({ counts: { red: 0 }, moves: [], runs: 3 }, ''), undefined, 'perf: a summary missing counts is refused')
  eq(
    perfDataOf({ counts: { red: 0, accepted: 0, yellow: 0, green: 1 }, moves: [{ ...moves[0], unit: 'parsecs' }], runs: 3 }, ''),
    undefined,
    'perf: an unknown unit is refused'
  )
  eq(ciDataOf({ passed: 'yes', failed: [], areas: [], ran: [], skipped: [] }), undefined, 'ci: a wrong shape is refused')
  // A failed job's command is the upload's: a line break in it would end the heading and post the rest as Markdown.
  const broken = render({ ci: { ...ci, passed: false, failed: [{ name: 'x', local: 'a\n\n@someone [l](https://example.invalid)\r# fake' }] } }, repo)
  eq(
    broken.split('\n')[1],
    '### ❌ Merge gate failed: x (`a @someone [l](https://example.invalid) # fake`) · ⏳ Benchmark budgets running',
    'comment: a failed job`s command stays on the heading'
  )
  eq(ciDataOf({ ...ci, shared: ['a`b](https://evil)'] })?.shared, ['a`b](https://evil)'], 'ci: a shared path is read as text')
  eq(
    render({ ci: { ...ci, skipped: [], shared: ['a`b](https://evil)'] } }, repo).includes("`a'b](https://evil)`"),
    true,
    'comment: a shared path is shown as code, its backticks replaced'
  )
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
