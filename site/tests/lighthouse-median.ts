// Pure helpers for the Lighthouse budget: which of three runs is the median, and a summary of each run for the report.
import { computeMedianRun } from 'lighthouse/core/lib/median-run.js'
import { z } from 'astro/zod'
import { inlineScripts } from '#build/headers/headers'

export const reportSchema = z.object({
  categories: z.record(z.string(), z.object({ score: z.number().nullable(), auditRefs: z.array(z.object({ id: z.string(), weight: z.number() })) })),
  audits: z.record(
    z.string(),
    z.object({ score: z.number().nullable(), scoreDisplayMode: z.string(), numericValue: z.number().optional(), details: z.unknown().optional() })
  )
})
export type Report = z.infer<typeof reportSchema>

export const PRESETS = ['mobile', 'desktop'] as const
export type Preset = (typeof PRESETS)[number]

/** The one preset a Lighthouse run audits, from LIGHTHOUSE_PRESET's value; throws on a missing or unknown one. */
export function presetOf(value: string | undefined): Preset {
  const preset = PRESETS.find(p => p === value)
  if (preset === undefined)
    throw new Error(`LIGHTHOUSE_PRESET is ${value === undefined ? 'not set' : `"${value}"`}: set it to mobile or desktop, or run mise run lighthouse for both`)
  return preset
}

const requests = z.object({ items: z.array(z.object({ resourceType: z.string().optional(), transferSize: z.number() })) })
const NOT_COUNTED = new Set(['notApplicable', 'informative', 'manual'])

/** Each Agentic Browsing audit: "pass" or "fail" when it counts, otherwise its display mode. */
export function agentic(run: Report): Record<string, string> {
  return Object.fromEntries(
    run.categories['agentic-browsing']!.auditRefs.map(({ id }) => {
      const audit = run.audits[id]!
      return [id, NOT_COUNTED.has(audit.scoreDisplayMode) ? audit.scoreDisplayMode : audit.score === 1 ? 'pass' : 'fail']
    })
  )
}

/** The gzipped transfer size of every script the page loaded over the network. An inline script is no request. */
export function networkScriptBytes(run: Report): number {
  const items = requests.parse(run.audits['network-requests']?.details).items
  return items.filter(i => i.resourceType === 'Script').reduce((sum, i) => sum + i.transferSize, 0)
}

/** The page's inline scripts, each gzipped on its own: JavaScript the page carries that no request shows. */
export function inlineScriptBytes(html: string): number {
  return inlineScripts(html).reduce((sum, body) => sum + Bun.gzipSync(body).length, 0)
}

/** Every gzipped byte of JavaScript a page brings: its inline scripts plus the scripts it loaded. */
export function scriptBytes(run: Report, html: string): number {
  return inlineScriptBytes(html) + networkScriptBytes(run)
}

/** The index of the run Lighthouse's own `computeMedianRun` picks (closest to the median FCP and TTI); throws on a run without either. */
export function medianIndex(runs: Report[]): number {
  return runs.indexOf(computeMedianRun(runs as never) as never)
}

const CATEGORIES = ['performance', 'accessibility', 'best-practices', 'seo'] as const
type Category = (typeof CATEGORIES)[number]

/** The four categories' scores as the report gives them: a null (an errored category) stays null. */
export function categoryScores(run: Report): Record<Category, number | null | undefined> {
  return Object.fromEntries(CATEGORIES.map(id => [id, run.categories[id]?.score])) as Record<Category, number | null | undefined>
}

/** The scored audits not at exactly 1 in each category. A null or missing score is a shortfall, never a pass. */
export function shortfalls(run: Report): Record<Category, string[]> {
  const failing = (id: Category) => {
    const category = run.categories[id]
    if (!category) throw new Error(`the report has no ${id} category`)
    return category.auditRefs.filter(a => a.weight > 0 && run.audits[a.id]?.score !== 1).map(a => a.id)
  }
  return Object.fromEntries(CATEGORIES.map(id => [id, failing(id)])) as Record<Category, string[]>
}

const value = (run: Report, id: string): number => {
  const v = run.audits[id]?.numericValue
  if (v === undefined) throw new Error(`the report has no ${id} value`)
  return v
}

export interface Summary {
  scores: Record<Category, number>
  agentic: Record<string, string>
  tbt: number
  lcp: number
  cls: number
  inlineScriptBytes: number
  networkScriptBytes: number
  fcp: number
  tti: number
  /** The tasks behind the TBT: see `tasksOf`. */
  tasks: string
}

const timedTask = z.object({ startTime: z.number(), duration: z.number() })
const longTask = timedTask.extend({ url: z.string() })

/**
 * The main-thread tasks a TBT miss needs named, which a bare TBT number does not: Lighthouse's long tasks (as it
 * simulates the phone run, each over 50 ms) as `start+length` and the page they belong to, then the observed tasks of
 * 20 ms or more as `start+length` after "seen". All in ms; empty when the run has none.
 */
export function tasksOf(run: Report): string {
  const long = z.object({ items: z.array(longTask) }).safeParse(run.audits['long-tasks']?.details).data?.items ?? []
  const seen = z.object({ items: z.array(timedTask) }).safeParse(run.audits['main-thread-tasks']?.details).data?.items ?? []
  const at = (t: { startTime: number; duration: number }): string => `${Math.round(t.startTime)}+${Math.round(t.duration)}`
  const parts = [...long.map(t => `${at(t)} ${t.url.split('/').at(-1) || '/'}`), ...seen.filter(t => t.duration >= 20).map(t => `seen ${at(t)}`)]
  return parts.join(', ')
}

export function summarise(run: Report, html: string): Summary {
  return {
    scores: Object.fromEntries(CATEGORIES.map(id => [id, Math.round(run.categories[id]!.score! * 100)])) as Summary['scores'],
    agentic: agentic(run),
    tbt: value(run, 'total-blocking-time'),
    lcp: value(run, 'largest-contentful-paint'),
    cls: value(run, 'cumulative-layout-shift'),
    inlineScriptBytes: inlineScriptBytes(html),
    networkScriptBytes: networkScriptBytes(run),
    fcp: value(run, 'first-contentful-paint'),
    tti: value(run, 'interactive'),
    tasks: tasksOf(run)
  }
}

// Agentic Browsing is scored as a fraction: an audit counts unless Lighthouse marks it not applicable, informative or
// manual (report-utils.js, calculateCategoryFraction). The budget is every counted audit passing, and exactly these
// counted: the site serves no ard.json and registers no WebMCP tools (ADR 0028), so those audits never count.
export const AGENTIC_COUNTED = ['agent-accessibility-tree', 'cumulative-layout-shift', 'llms-txt']
export const JS_CEILING_BYTES = 120 * 1024
export const LCP_BUDGET_MS = 1800

/** What one run misses of the budget, as the ids of what failed it, grouped by the Lighthouse test that asserts each. */
export interface Misses {
  /** A category below 1, then a scored audit below 1. */
  categories: string[]
  /** A counted Agentic Browsing audit not passing (or one counted that should not be, or not counted that should), and
   * the WebMCP flag not taking (`webmcp-registered-tools`). */
  agentic: string[]
  /** No network script (`network-scripts`), scripts over the ceiling (`scripts`), and any layout shift. */
  scripts: string[]
  /** On the phone run, an LCP over budget. */
  lcp: string[]
}

/** The budget, in one place: what `run` misses of it (tests/lighthouse.spec.ts asserts each group empty). */
export function misses(run: Report, html: string, preset: Preset): Misses {
  const categories = new Set<string>()
  for (const [id, score] of Object.entries(categoryScores(run))) if (score !== 1) categories.add(id)
  for (const ids of Object.values(shortfalls(run))) for (const id of ids) categories.add(id)
  const agenticMisses = new Set<string>()
  const results = agentic(run)
  for (const [id, result] of Object.entries(results)) {
    const counts = result === 'pass' || result === 'fail'
    if (counts ? result === 'fail' || !AGENTIC_COUNTED.includes(id) : AGENTIC_COUNTED.includes(id)) agenticMisses.add(id)
  }
  for (const id of AGENTIC_COUNTED) if (!(id in results)) agenticMisses.add(id)
  if (results['webmcp-registered-tools'] !== 'informative') agenticMisses.add('webmcp-registered-tools')
  const scripts: string[] = []
  if (networkScriptBytes(run) === 0) scripts.push('network-scripts')
  else if (scriptBytes(run, html) >= JS_CEILING_BYTES) scripts.push('scripts')
  if (run.audits['cumulative-layout-shift']?.numericValue !== 0) scripts.push('cumulative-layout-shift')
  const lcp = run.audits['largest-contentful-paint']?.numericValue
  const slow = preset === 'mobile' && !(lcp !== undefined && lcp < LCP_BUDGET_MS)
  return { categories: [...categories], agentic: [...agenticMisses], scripts, lcp: slow ? ['largest-contentful-paint'] : [] }
}

/** Every id misses names, once each, in its groups' order: what the report's FAIL row says. Empty when the run passes. */
export function failures(run: Report, html: string, preset: Preset): string[] {
  return [...new Set(Object.values(misses(run, html, preset)).flat())]
}

export interface Row {
  summary: Summary
  median: boolean
  /** What failed the run (`failures`); empty when it passed. */
  failures: string[]
}

/** One Markdown table for a preset: a row per page and run. */
export function markdownTable(preset: string, pages: { path: string; rows: Row[] }[]): string {
  const head = [
    'Page',
    'Run',
    'Perf',
    'A11y',
    'BP',
    'SEO',
    'Agentic (counted)',
    'TBT ms',
    'LCP ms',
    'CLS',
    'JS bytes (inline + network)',
    'FCP ms',
    'TTI ms',
    'Long tasks (start+ms)',
    'Result'
  ]
  const lines = [`### Lighthouse, ${preset}`, '', `| ${head.join(' | ')} |`, `|${head.map(() => ' --- ').join('|')}|`]
  for (const { path, rows } of pages) {
    rows.forEach(({ summary: s, median, failures: failed }, i) => {
      const counted = Object.entries(s.agentic).filter(([, r]) => r === 'pass' || r === 'fail')
      const cells = [
        path,
        `${i + 1}${median ? ' (median)' : ''}`,
        ...CATEGORIES.map(id => s.scores[id]),
        counted.map(([id, r]) => `${id} ${r}`).join(', '),
        Math.round(s.tbt),
        Math.round(s.lcp),
        s.cls,
        `${s.inlineScriptBytes + s.networkScriptBytes} (${s.inlineScriptBytes} + ${s.networkScriptBytes})`,
        Math.round(s.fcp),
        Math.round(s.tti),
        s.tasks,
        failed.length === 0 ? 'pass' : `FAIL: ${failed.join(', ')}`
      ]
      lines.push(`| ${cells.join(' | ')} |`)
    })
  }
  return `${lines.join('\n')}\n`
}

const lcpNode = z.object({ type: z.literal('node'), path: z.string(), selector: z.string() })
const lcpBreakdown = z.object({ items: z.array(z.unknown()) })

/** The run's largest contentful paint element, from Lighthouse 13's LCP breakdown insight: its tag and selector. */
export function lcpElement(run: Report): { tag: string; selector: string } {
  const items = lcpBreakdown.safeParse(run.audits['lcp-breakdown-insight']?.details).data?.items ?? []
  const node = items.map(item => lcpNode.safeParse(item).data).find(found => found !== undefined)
  if (!node) throw new Error('the run names no LCP element')
  const tag = node.path.split(',').at(-1)
  if (!tag) throw new Error(`the LCP element's path "${node.path}" names no tag`)
  return { tag: tag.toLowerCase(), selector: node.selector }
}
