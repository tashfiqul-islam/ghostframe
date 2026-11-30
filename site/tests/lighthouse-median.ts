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

/** Whether two records hold the same entries, whatever order their keys came in. */
export function sameEntries(a: Record<string, string>, b: Record<string, string>): boolean {
  const sorted = (r: Record<string, string>) => JSON.stringify(Object.entries(r).toSorted(([x], [y]) => x.localeCompare(y)))
  return sorted(a) === sorted(b)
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
    tti: value(run, 'interactive')
  }
}

export interface Row {
  summary: Summary
  median: boolean
  passed: boolean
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
    'Result'
  ]
  const lines = [`### Lighthouse, ${preset}`, '', `| ${head.join(' | ')} |`, `|${head.map(() => ' --- ').join('|')}|`]
  for (const { path, rows } of pages) {
    rows.forEach(({ summary: s, median, passed }, i) => {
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
        passed ? 'pass' : 'FAIL'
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
