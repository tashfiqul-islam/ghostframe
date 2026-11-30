// The Lighthouse budget: 100 in Performance, Accessibility, Best Practices and SEO, and every counted Agentic Browsing
// audit passing, mobile and desktop, on every page.
// One run of this file audits one preset, the one LIGHTHOUSE_PRESET names (mobile or desktop): CI runs each in its own
// job, and `mise run lighthouse` runs mobile, then desktop. A missing or unknown preset fails before any audit.
// Each page and preset runs three times, one after another, and every assertion reads the median run, as Lighthouse's CI
// guidance recommends (its own computeMedianRun picks it). A run that errors fails the test: no retry, no replacement.
// Run against the built site served with real status codes: `bun test ./tests/lighthouse.spec.ts` after a build.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { builtFile, builtPages } from '#build/page-text/pages'
import { chromeFlags } from './chrome-flags'
import {
  agentic,
  categoryScores,
  lcpElement,
  markdownTable,
  medianIndex,
  presetOf,
  reportSchema,
  networkScriptBytes,
  sameEntries,
  scriptBytes,
  shortfalls,
  summarise,
  type Preset,
  type Report,
  type Row
} from './lighthouse-median'

const site = join(import.meta.dir, '..')
const port = 4410
const preset = presetOf(Bun.env['LIGHTHOUSE_PRESET'])
// The Chrome to audit with: CI sets it, and site/mise.toml sets Windows' install path.
const chrome = Bun.env['CHROME_PATH']
if (!chrome) throw new Error('CHROME_PATH is not set: run mise run lighthouse, or set it to a Chrome binary')
const pages = builtPages(join(site, 'dist'))
if (pages.length === 0) throw new Error('no built pages: run the build first')
// Lighthouse 13.6 will not audit a page that answers 404 (ERRORED_DOCUMENT_REQUEST, every category null), so the 404
// page is audited at /404.html, where it is a file served with 200. tests/landing.e2e.ts holds the real 404 status.

const RUNS = 3
// Three runs of one page take up to a minute or so; this is the time allowed, not a budget.
const TEST_TIMEOUT_MS = 300_000

let server: ReturnType<typeof Bun.spawn>
beforeAll(async () => {
  server = Bun.spawn(['bun', join(site, 'tests/serve.ts'), join(site, 'dist'), String(port)], { stdout: 'ignore' })
  await serverUp(100)
})

/** Waits for the server's health route rather than a fixed sleep: one try every 100 ms, `left` tries in all. */
async function serverUp(left: number): Promise<void> {
  const up = await fetch(`http://localhost:${port}/__health`).then(
    r => r.ok,
    () => false
  )
  if (up) return
  if (left === 0) throw new Error('the test server did not start within 10 s')
  await Bun.sleep(100)
  return serverUp(left - 1)
}

// The lockfile's Lighthouse, called as the checker specs call their binaries: nothing is fetched outside the lockfile.
const lighthouseBin = join(site, 'node_modules', '.bin', process.platform === 'win32' ? 'lighthouse.exe' : 'lighthouse')

function lighthouse(path: string, preset: Preset): Report {
  const dir = mkdtempSync(join(tmpdir(), 'lh-'))
  const out = join(dir, 'report.json')
  const args = [
    lighthouseBin,
    `http://localhost:${port}${path}`,
    '--quiet',
    '--output=json',
    `--output-path=${out}`,
    `--chrome-path=${chrome}`,
    // WebMCP is behind an origin trial (Chrome 149 to 162); the feature flag turns it on without a token, so the WebMCP
    // audits run instead of reading "not applicable". Agentic Browsing runs beside Performance: alone, CLS errors.
    `--chrome-flags=${chromeFlags()}`
  ]
  if (preset === 'desktop') args.push('--preset=desktop')
  try {
    const run = Bun.spawnSync(args, { cwd: site })
    if (run.exitCode !== 0) throw new Error(`lighthouse failed on ${path} (${preset}): ${run.stderr.toString()}`)
    return reportSchema.parse(JSON.parse(readFileSync(out, 'utf8')))
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
  }
}

// Agentic Browsing is scored as a fraction: an audit counts unless Lighthouse marks it not applicable, informative or
// manual (report-utils.js, calculateCategoryFraction). The budget is every counted audit passing, and exactly these
// counted: the site serves no ard.json and registers no WebMCP tools (ADR 0028), so those audits never count.
const AGENTIC_COUNTED = ['agent-accessibility-tree', 'cumulative-layout-shift', 'llms-txt']

const JS_CEILING_BYTES = 120 * 1024
const ALL_ONE = { performance: 1, accessibility: 1, 'best-practices': 1, seo: 1 }
/** A page's built HTML, whose inline scripts the script budget counts beside the network's. */
const html = (path: string): string => readFileSync(builtFile(join(site, 'dist'), path), 'utf8')
const LCP_BUDGET_MS = 1800

/** The counted Agentic Browsing audits of a run, each "pass" or "fail". */
const counted = (run: Report): Record<string, string> => Object.fromEntries(Object.entries(agentic(run)).filter(([, r]) => r === 'pass' || r === 'fail'))

/** Whether one run meets every budget below; the report shows it for all three runs, the tests assert it on the median. */
function passes(run: Report, path: string, preset: Preset): boolean {
  const clean = Object.values(shortfalls(run)).every(ids => ids.length === 0) && Object.values(categoryScores(run)).every(s => s === 1)
  const agenticOk = sameEntries(counted(run), Object.fromEntries(AGENTIC_COUNTED.map(id => [id, 'pass'])))
  const lcp = run.audits['largest-contentful-paint']?.numericValue
  return (
    clean &&
    agenticOk &&
    agentic(run)['webmcp-registered-tools'] === 'informative' &&
    networkScriptBytes(run) > 0 &&
    scriptBytes(run, html(path)) < JS_CEILING_BYTES &&
    run.audits['cumulative-layout-shift']?.numericValue === 0 &&
    (preset === 'desktop' || (lcp !== undefined && lcp < LCP_BUDGET_MS))
  )
}

interface Runs {
  all: Report[]
  median: number
}
// A crashed page and preset is stored as its error and rethrown, so it is never run a second time: no retry.
const results = new Map<string, Runs | Error>()
/** Three Lighthouse runs per page and preset, one after another, shared by that page's budget tests. */
function runs(path: string, preset: Preset): Runs {
  const key = `${preset} ${path}`
  if (!results.has(key)) {
    try {
      const all = Array.from({ length: RUNS }, () => lighthouse(path, preset))
      results.set(key, { all, median: medianIndex(all) })
    } catch (error) {
      results.set(key, error instanceof Error ? error : new Error(String(error)))
    }
  }
  const stored = results.get(key)!
  if (stored instanceof Error) throw stored
  return stored
}
/** The median run of a page and preset: what every assertion reads. */
const report = (path: string, preset: Preset): Report => {
  const { all, median } = runs(path, preset)
  return all[median]!
}

// The record of all three runs: stdout, a gitignored file, and CI's job summary when there is one.
afterAll(() => {
  server.kill()
  const done = pages.filter(path => !(results.get(`${preset} ${path}`) instanceof Error) && results.has(`${preset} ${path}`))
  if (done.length === 0) return
  const markdown = markdownTable(
    preset,
    done.map(path => {
      const { all, median } = results.get(`${preset} ${path}`) as Runs
      const rows: Row[] = all.map((run, i) => ({ summary: summarise(run, html(path)), median: i === median, passed: passes(run, path, preset) }))
      return { path, rows }
    })
  )
  console.log(`\n${markdown}`)
  const dir = join(site, 'test-results-lighthouse')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'report.md'), markdown)
  const summary = Bun.env['GITHUB_STEP_SUMMARY']
  if (summary) appendFileSync(summary, `${markdown}\n`)
})

describe(`Lighthouse, ${preset}`, () => {
  test.each(pages)(
    '%s scores exactly 1 in each of the four categories, with no scored audit below 1 or unscored',
    path => {
      const run = report(path, preset)
      expect(categoryScores(run)).toEqual(ALL_ONE)
      expect(shortfalls(run)).toEqual({ performance: [], accessibility: [], 'best-practices': [], seo: [] })
    },
    TEST_TIMEOUT_MS
  )

  test.each(pages)(
    '%s passes every Agentic Browsing audit that counts, and exactly the planned ones count',
    path => {
      const run = report(path, preset)
      expect(counted(run)).toEqual(Object.fromEntries(AGENTIC_COUNTED.map(id => [id, 'pass'])))
      // The flag took: Chrome exposed WebMCP, so the registered-tools audit ran (it lists none) rather than going N/A.
      expect(agentic(run)['webmcp-registered-tools']).toBe('informative')
    },
    TEST_TIMEOUT_MS
  )

  test.each(pages)(
    '%s brings under 120 KB of JavaScript, inline and loaded, gzipped, and never shifts',
    path => {
      const run = report(path, preset)
      // The network's share above 0: every page loads the footer's script, so a 0 means the network count went blind.
      // The inline share is never 0 (the head script), so the total alone could not show it.
      expect(networkScriptBytes(run)).toBeGreaterThan(0)
      expect(scriptBytes(run, html(path))).toBeLessThan(JS_CEILING_BYTES)
      expect(run.audits['cumulative-layout-shift']?.numericValue).toBe(0)
    },
    TEST_TIMEOUT_MS
  )
})

// The mid-range phone of the budget is Lighthouse's mobile run: simulated slow 4G and a 4x slower CPU. It runs with the
// mobile preset, as its median run is the mobile one.
if (preset === 'mobile') {
  test.each(pages)(
    '%s paints its largest content within 1.8 s on the throttled phone run',
    path => {
      expect(report(path, 'mobile').audits['largest-contentful-paint']?.numericValue).toBeLessThan(LCP_BUDGET_MS)
    },
    TEST_TIMEOUT_MS
  )

  // ADR 0018 and the plan's Global Constraints: the landing page's largest content is the hero's headline text.
  test(
    "/'s largest contentful paint is the hero's headline",
    () => {
      expect(lcpElement(report('/', 'mobile')).tag).toBe('h1')
    },
    TEST_TIMEOUT_MS
  )
}
