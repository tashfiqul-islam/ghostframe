// Pure helpers for the Lighthouse budget: which of three runs is the median, and a summary of each run for the report.
import { computeMedianRun } from 'lighthouse/core/lib/median-run.js'
import { z } from 'astro/zod'

export const reportSchema = z.object({
  categories: z.record(z.string(), z.object({ score: z.number().nullable(), auditRefs: z.array(z.object({ id: z.string(), weight: z.number() })) })),
  audits: z.record(
    z.string(),
    z.object({ score: z.number().nullable(), scoreDisplayMode: z.string(), numericValue: z.number().optional(), details: z.unknown().optional() })
  )
})
export type Report = z.infer<typeof reportSchema>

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

/** The gzipped transfer size of every script the page loaded. */
export function scriptBytes(run: Report): number {
  const items = requests.parse(run.audits['network-requests']?.details).items
  return items.filter(i => i.resourceType === 'Script').reduce((sum, i) => sum + i.transferSize, 0)
}

/** The index of the run Lighthouse's own `computeMedianRun` picks (closest to the median FCP and TTI); throws on a run without either. */
export function medianIndex(runs: Report[]): number {
  return runs.indexOf(computeMedianRun(runs as never) as never)
}

const CATEGORIES = ['performance', 'accessibility', 'best-practices', 'seo'] as const
const value = (run: Report, id: string): number => {
  const v = run.audits[id]?.numericValue
  if (v === undefined) throw new Error(`the report has no ${id} value`)
  return v
}

export interface Summary {
  scores: Record<(typeof CATEGORIES)[number], number>
  agentic: Record<string, string>
  tbt: number
  lcp: number
  cls: number
  scriptBytes: number
  fcp: number
  tti: number
}

export function summarise(run: Report): Summary {
  return {
    scores: Object.fromEntries(CATEGORIES.map(id => [id, Math.round(run.categories[id]!.score! * 100)])) as Summary['scores'],
    agentic: agentic(run),
    tbt: value(run, 'total-blocking-time'),
    lcp: value(run, 'largest-contentful-paint'),
    cls: value(run, 'cumulative-layout-shift'),
    scriptBytes: scriptBytes(run),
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
  const head = ['Page', 'Run', 'Perf', 'A11y', 'BP', 'SEO', 'Agentic (counted)', 'TBT ms', 'LCP ms', 'CLS', 'JS bytes', 'FCP ms', 'TTI ms', 'Result']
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
        s.scriptBytes,
        Math.round(s.fcp),
        Math.round(s.tti),
        passed ? 'pass' : 'FAIL'
      ]
      lines.push(`| ${cells.join(' | ')} |`)
    })
  }
  return `${lines.join('\n')}\n`
}
