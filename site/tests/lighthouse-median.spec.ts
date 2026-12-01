// The median-run helper, on literal fixtures: small fake reports with only the audits the helper reads.
import { expect, test } from 'bun:test'
import {
  AGENTIC_COUNTED,
  categoryScores,
  failures,
  lcpElement,
  markdownTable,
  medianIndex,
  misses,
  presetOf,
  reportSchema,
  scriptBytes,
  shortfalls,
  summarise,
  tasksOf,
  type Report
} from './lighthouse-median'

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

// Two inline scripts of 3 bytes each gzip to 23 bytes apiece (Bun.gzipSync); the external one is the network's.
const html = '<script>a()</script><script src="/_astro/x.js"></script><script type="module">b()</script>'

test('summarise reads the scores, counted audits, timings and gzipped script bytes, inline and network', () => {
  expect(summarise(fake(800, 1500), html)).toEqual({
    scores: { performance: 99, accessibility: 100, 'best-practices': 100, seo: 100 },
    agentic: { 'llms-txt': 'pass', 'webmcp-registered-tools': 'informative' },
    tbt: 40,
    lcp: 900,
    cls: 0,
    inlineScriptBytes: 46,
    networkScriptBytes: 1500,
    fcp: 800,
    tti: 1500,
    tasks: ''
  })
})

test("a page's script bytes are its inline scripts gzipped plus the network's Script transfers", () => {
  expect(scriptBytes(fake(800, 1500), html)).toBe(1546)
  expect(scriptBytes(fake(800, 1500), '<p>no scripts</p>')).toBe(1500)
})

test('a scored audit with a null or missing score is a shortfall, never a pass', () => {
  const run = fake(800, 1500)
  run.categories['seo']!.auditRefs = [
    { id: 'llms-txt', weight: 1 },
    { id: 'webmcp-registered-tools', weight: 1 },
    { id: 'gone', weight: 1 },
    { id: 'webmcp-registered-tools', weight: 0 }
  ]
  expect(shortfalls(run)).toEqual({ performance: [], accessibility: [], 'best-practices': [], seo: ['webmcp-registered-tools', 'gone'] })
})

test('each of the four category scores is read as it is, a null kept null', () => {
  const run = fake(800, 1500)
  run.categories['seo']!.score = null
  expect(categoryScores(run)).toEqual({ performance: 0.99, accessibility: 1, 'best-practices': 1, seo: null })
})

test('the table has one row per run, marks the median, and names why a run failed', () => {
  const rows = [0, 1, 2].map(i => ({
    summary: summarise(fake(800 + i, 1500), html),
    median: i === 1,
    failures: i === 2 ? ['total-blocking-time', 'webmcp-registered-tools'] : []
  }))
  const lines = markdownTable('mobile', [{ path: '/', rows }]).split('\n')
  expect(lines[0]).toBe('### Lighthouse, mobile')
  expect(lines.filter(l => l.startsWith('| /'))).toHaveLength(3)
  expect(lines.find(l => l.includes('| 2 '))).toContain('median')
  expect(lines.find(l => l.includes('| 2 '))).toEndWith('| pass |')
  expect(lines.find(l => l.includes('| 3 '))).toEndWith('| FAIL: total-blocking-time, webmcp-registered-tools |')
})

/** A run meeting every budget: 1 in the four categories, the three counted Agentic Browsing audits passing. */
function perfect(): Report {
  const run = fake(800, 1500)
  run.categories['performance']!.score = 1
  run.categories['performance']!.auditRefs = [{ id: 'total-blocking-time', weight: 30 }]
  run.categories['agentic-browsing']!.auditRefs = AGENTIC_COUNTED.map(id => ({ id, weight: 1 })).concat({ id: 'webmcp-registered-tools', weight: 0 })
  run.audits['agent-accessibility-tree'] = { score: 1, scoreDisplayMode: 'binary' }
  run.audits['cumulative-layout-shift']!.scoreDisplayMode = 'numeric'
  return run
}

test('a run meeting every budget has no failure', () => {
  expect(failures(perfect(), html, 'mobile')).toEqual([])
})

// A run can score 100 everywhere and still fail: a scored audit at 0.99 rounds into a 100, and the Agentic Browsing,
// WebMCP, script, CLS and LCP budgets have no category score to show. Each failure names its audit.
test('a run scoring 100 everywhere names each audit that failed it', () => {
  const run = perfect()
  run.audits['total-blocking-time']!.score = 0.99
  run.audits['llms-txt']!.score = 0
  run.audits['webmcp-registered-tools']!.scoreDisplayMode = 'notApplicable'
  run.audits['cumulative-layout-shift']!.numericValue = 0.01
  run.audits['largest-contentful-paint']!.numericValue = 1800
  expect(summarise(run, html).scores).toEqual({ performance: 100, accessibility: 100, 'best-practices': 100, seo: 100 })
  expect(failures(run, html, 'mobile')).toEqual([
    'total-blocking-time',
    'llms-txt',
    'webmcp-registered-tools',
    'cumulative-layout-shift',
    'largest-contentful-paint'
  ])
  // The LCP budget is the phone run's only.
  expect(failures(run, html, 'desktop')).not.toContain('largest-contentful-paint')
})

test('a category below 1, and a script total over the ceiling or blind to the network, are named too', () => {
  const run = perfect()
  run.categories['seo']!.score = 0.98
  expect(failures(run, html, 'desktop')).toEqual(['seo'])
  run.categories['seo']!.score = 1
  run.audits['network-requests']!.details = { items: [{ resourceType: 'Script', transferSize: 130 * 1024 }] }
  expect(failures(run, html, 'desktop')).toEqual(['scripts'])
  run.audits['network-requests']!.details = { items: [] }
  expect(failures(run, html, 'desktop')).toEqual(['network-scripts'])
})

test('the preset is the one LIGHTHOUSE_PRESET names, mobile or desktop', () => {
  expect([presetOf('mobile'), presetOf('desktop')]).toEqual(['mobile', 'desktop'])
})

test('a missing or unknown preset throws, naming the variable', () => {
  expect(() => presetOf(undefined)).toThrow('LIGHTHOUSE_PRESET is not set')
  expect(() => presetOf('')).toThrow('LIGHTHOUSE_PRESET is "": set it to mobile or desktop')
  expect(() => presetOf('tablet')).toThrow('LIGHTHOUSE_PRESET is "tablet": set it to mobile or desktop')
})

// Lighthouse 13 names the LCP element in the LCP breakdown insight: a table of subparts, then the element's node.
const withLcpNode = (node: Record<string, unknown> | undefined): Report =>
  reportSchema.parse({
    categories: {},
    audits: {
      'lcp-breakdown-insight': {
        score: 1,
        scoreDisplayMode: 'metricSavings',
        details: { type: 'list', items: [{ type: 'table', items: [] }, ...(node ? [node] : [])] }
      }
    }
  })

test('the LCP element is read from the breakdown insight as its tag, in lower case', () => {
  const run = withLcpNode({ type: 'node', path: '1,HTML,1,BODY,3,MAIN,0,SECTION,0,DIV,2,H1', selector: 'div.hero > h1', snippet: '<h1>' })
  expect(lcpElement(run)).toEqual({ tag: 'h1', selector: 'div.hero > h1' })
})

test('a run whose breakdown names no element throws', () => {
  expect(() => lcpElement(withLcpNode(undefined))).toThrow('the run names no LCP element')
})

// Fix wave item 33: the budget lives in one place. The Lighthouse tests assert each group of misses empty, and the
// report's FAIL rows list the same misses, so the two cannot drift apart.
test('misses groups what a run misses by the test that asserts it, and failures lists them all', () => {
  const run = perfect()
  run.categories['seo']!.score = 0.98
  run.audits['total-blocking-time']!.score = 0.99
  run.audits['llms-txt']!.score = 0
  run.audits['network-requests']!.details = { items: [{ resourceType: 'Script', transferSize: 130 * 1024 }] }
  run.audits['cumulative-layout-shift']!.numericValue = 0.01
  run.audits['largest-contentful-paint']!.numericValue = 1800
  expect(misses(run, html, 'mobile')).toEqual({
    categories: ['seo', 'total-blocking-time'],
    agentic: ['llms-txt'],
    scripts: ['scripts', 'cumulative-layout-shift'],
    lcp: ['largest-contentful-paint']
  })
  expect(failures(run, html, 'mobile')).toEqual(['seo', 'total-blocking-time', 'llms-txt', 'scripts', 'cumulative-layout-shift', 'largest-contentful-paint'])
  expect(misses(perfect(), html, 'mobile')).toEqual({ categories: [], agentic: [], scripts: [], lcp: [] })
})

test('the tasks behind a TBT miss are named: the long tasks with their page, then the observed tasks of 20 ms or more', () => {
  const run = fake(800, 1500)
  run.audits['long-tasks'] = {
    score: null,
    scoreDisplayMode: 'informative',
    details: {
      items: [
        { url: 'http://localhost:4410/', startTime: 837.6, duration: 109.4 },
        { url: 'Unattributable', startTime: 757, duration: 80 }
      ]
    }
  }
  run.audits['main-thread-tasks'] = {
    score: null,
    scoreDisplayMode: 'informative',
    details: {
      items: [
        { startTime: 82, duration: 54.4 },
        { startTime: 49, duration: 19.9 },
        { startTime: 149, duration: 20 }
      ]
    }
  }
  expect(tasksOf(run)).toBe('838+109 /, 757+80 Unattributable, seen 82+54, seen 149+20')
  expect(tasksOf(fake(800, 1500))).toBe('')
})
