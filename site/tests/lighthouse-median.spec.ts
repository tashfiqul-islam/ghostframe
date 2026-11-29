// The median-run helper, on literal fixtures: small fake reports with only the audits the helper reads.
import { expect, test } from 'bun:test'
import { markdownTable, medianIndex, reportSchema, sameEntries, summarise, type Report } from './lighthouse-median'

const fake = (fcp: number | undefined, tti: number | undefined, extra: Record<string, unknown> = {}): Report =>
  reportSchema.parse({
    categories: {
      performance: { score: 0.99, auditRefs: [] },
      accessibility: { score: 1, auditRefs: [] },
      'best-practices': { score: 1, auditRefs: [] },
      seo: { score: 1, auditRefs: [] },
      'agentic-browsing': {
        score: 1,
        auditRefs: [
          { id: 'llms-txt', weight: 1 },
          { id: 'webmcp-registered-tools', weight: 0 }
        ]
      }
    },
    audits: {
      'first-contentful-paint': { score: 1, scoreDisplayMode: 'numeric', numericValue: fcp },
      interactive: { score: 1, scoreDisplayMode: 'numeric', numericValue: tti },
      'total-blocking-time': { score: 1, scoreDisplayMode: 'numeric', numericValue: 40 },
      'largest-contentful-paint': { score: 1, scoreDisplayMode: 'numeric', numericValue: 900 },
      'cumulative-layout-shift': { score: 1, scoreDisplayMode: 'numeric', numericValue: 0 },
      'llms-txt': { score: 1, scoreDisplayMode: 'binary' },
      'webmcp-registered-tools': { score: null, scoreDisplayMode: 'informative' },
      'network-requests': {
        score: null,
        scoreDisplayMode: 'notApplicable',
        details: {
          items: [
            { resourceType: 'Script', transferSize: 1000 },
            { resourceType: 'Script', transferSize: 500 },
            { resourceType: 'Image', transferSize: 9000 }
          ]
        }
      }
    },
    ...extra
  })

test('the median run is the one Lighthouse picks: closest to the median FCP and TTI', () => {
  // Medians are FCP 1000 and TTI 2000: run 1 sits on both.
  const runs = [fake(800, 1500), fake(1000, 2000), fake(1900, 4000)]
  expect(medianIndex(runs)).toBe(1)
  // Order does not matter.
  expect(medianIndex([runs[2]!, runs[0]!, runs[1]!])).toBe(2)
})

test('a run missing its FCP throws', () => {
  expect(() => medianIndex([fake(800, 1500), fake(undefined, 2000), fake(900, 1800)])).toThrow('missing an FCP')
})

test('a run missing its TTI throws', () => {
  expect(() => medianIndex([fake(800, 1500), fake(1000, undefined), fake(900, 1800)])).toThrow('missing a TTI')
})

test('summarise reads the scores, counted audits, timings and gzipped script bytes', () => {
  expect(summarise(fake(800, 1500))).toEqual({
    scores: { performance: 99, accessibility: 100, 'best-practices': 100, seo: 100 },
    agentic: { 'llms-txt': 'pass', 'webmcp-registered-tools': 'informative' },
    tbt: 40,
    lcp: 900,
    cls: 0,
    scriptBytes: 1500,
    fcp: 800,
    tti: 1500
  })
})

test('the table has one row per run, marks the median, and says whether it passed', () => {
  const rows = [0, 1, 2].map(i => ({ summary: summarise(fake(800 + i, 1500)), median: i === 1, passed: i !== 2 }))
  const lines = markdownTable('mobile', [{ path: '/', rows }]).split('\n')
  expect(lines[0]).toBe('### Lighthouse, mobile')
  expect(lines.filter(l => l.startsWith('| /'))).toHaveLength(3)
  expect(lines.find(l => l.includes('| 2 '))).toContain('median')
  expect(lines.find(l => l.includes('| 3 '))).toContain('FAIL')
})

test('counted audits compare by entries, not key order', () => {
  expect(sameEntries({ a: 'pass', b: 'pass' }, { b: 'pass', a: 'pass' })).toBe(true)
  expect(sameEntries({ a: 'pass', b: 'fail' }, { b: 'pass', a: 'pass' })).toBe(false)
  expect(sameEntries({ a: 'pass' }, { a: 'pass', b: 'pass' })).toBe(false)
})
