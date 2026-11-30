// The checks that run over site/ after the build: every finding names its file and says what is wrong. One entry
// point, so CI, the pre-push hook and a person all run the same rules.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { checkFacts } from '../facts/facts'
import { pageText } from '../page-text/page-text'
import { BRAND_FILES, readSiteData } from '../site-data/site-data'
import { rawValues, readTokens, undeclaredBreakpoints, undeclaredTokens } from '../tokens/tokens'

export interface Inputs {
  /** The site/ folder, holding dist/ after a build. */
  site: string
  /** The repository root the facts come from. */
  repo: string
}

// Names used inside the project that must never reach a page (GLOSSARY: internal name): spec versions (v8), phases
// (phase 5), and spec section numbers, in brackets (7.14), after a section sign (§9, § 4.2) or the word (section 4.2).
// An action ref's tag (oven-sh/setup-bun@v2) is not a spec version.
const INTERNAL_NAMES = [/(?<![@\w/])v\d+(?![.\d])/g, /\bphase \d+\b/gi, /\(\d+\.\d+\)/g, /§\s?\d+(?:\.\d+)*/g, /\bsection \d+(?:\.\d+)*/gi]
// Where raw values may stand: the token file, and fonts.css, which subset.ts writes (its @font-face descriptors are
// the font files' own ranges, not styles).
const VALUE_SOURCES = new Set(['src/styles/tokens.css', 'src/styles/fonts.css'])
const SKIP = new Set(['dist', 'node_modules', '.astro', 'test-results', 'playwright-report', '.lighthouseci'])

export function checkSite({ site, repo }: Inputs): string[] {
  const { facts, releases, brand } = readSiteData(repo)
  const releaseVersions = releases.map(r => r.version)
  const findings: string[] = []
  const at = (file: string, message: string) => findings.push(`${relative(site, file).replaceAll('\\', '/')}: ${message}`)

  // Text files (llms.txt) read as a page with no markup: the same facts and the same internal names apply.
  for (const page of files(join(site, 'dist')).filter(f => f.endsWith('.html') || f.endsWith('.txt'))) {
    const html = readFileSync(page, 'utf8')
    for (const finding of checkFacts(html, facts, releaseVersions)) at(page, finding)
    for (const name of internalNames(html)) at(page, `internal name "${name}"`)
  }

  for (const page of files(join(site, 'dist')).filter(f => f.endsWith('.html'))) {
    for (const finding of firstPaintFindings(page)) at(page, finding)
  }

  const source = files(site, SKIP)
  for (const file of source.filter(f => /\.(js|mjs|cjs|jsx)$/.test(f))) at(file, 'hand-written JavaScript; the site is TypeScript only (ADR 0023)')

  const shippedBrand = join(site, 'public', 'brand')
  const listed: readonly string[] = BRAND_FILES
  for (const path of BRAND_FILES) {
    const copy = join(shippedBrand, path)
    if (!existsSync(copy)) at(copy, 'missing; build/brand/copy.ts copies every file in BRAND_FILES')
    else if (!brand.get(path)?.equals(readFileSync(copy))) {
      at(copy, `differs from docs/design/brand/${path}; brand files ship as exported (ADR 0018)`)
    }
  }
  for (const file of files(shippedBrand)) {
    if (!listed.includes(relative(shippedBrand, file).replaceAll('\\', '/'))) at(file, 'not in BRAND_FILES (build/site-data)')
  }

  const tokens = readTokens(readFileSync(join(site, 'src/styles/tokens.css'), 'utf8'))
  for (const file of source.filter(f => /\.(css|astro)$/.test(f))) {
    const css = readFileSync(file, 'utf8')
    for (const name of undeclaredTokens(css, tokens)) at(file, `undeclared token ${name}`)
    for (const width of undeclaredBreakpoints(css, tokens)) at(file, `breakpoint ${width} is not a --bp-* token in tokens.css`)
    if (!VALUE_SOURCES.has(relative(site, file).replaceAll('\\', '/'))) for (const finding of rawValues(styleOf(file, css))) at(file, finding)
  }
  return findings
}

// First paint on Lighthouse's mobile run (Lantern: 150 ms round trips, HTTP/1.1, TCP slow start from 10 segments)
// waits for the page, then for every stylesheet it links. Three linked stylesheets put a cold connection (300 ms, and
// 450 ms once one passed the window three connections share) behind the page, and FCP passed 1075 ms, the last that
// scores 1. With every style inline, first paint waits for the page alone: 600 ms to 14.6 KB, 750 ms to 43.8 KB, 150 ms
// more per 30 KB after that. 40 KB keeps the page in two round trips with room for the response headers.
const PAGE_GZIP_BUDGET = 40 * 1024

/** A page's first-paint findings: a linked (render-blocking) stylesheet, or gzipped bytes over the budget. */
function firstPaintFindings(page: string): string[] {
  const html = readFileSync(page)
  const findings = [...html.toString('utf8').matchAll(/<link\b[^>]*\brel="stylesheet"[^>]*\bhref="([^"]+)"/g)].map(
    m => `links the stylesheet ${m[1]}; first paint would wait for it, so styles ship inline (build.inlineStylesheets)`
  )
  // Level 9, as tests/serve.ts serves it to Lighthouse.
  const bytes = Bun.gzipSync(html, { level: 9 }).length
  if (bytes > PAGE_GZIP_BUDGET) findings.push(`${bytes} bytes gzipped, over the ${PAGE_GZIP_BUDGET}-byte budget for two round trips`)
  return findings
}

/** The CSS of a stylesheet, or of an .astro file's <style> blocks (its markup and scripts are not styles). */
function styleOf(file: string, text: string): string {
  return file.endsWith('.astro') ? [...text.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('\n') : text
}

function internalNames(html: string): string[] {
  const text = pageText(html, { demo: 'keep' })
  return INTERNAL_NAMES.flatMap(p => [...text.matchAll(p)].map(m => ({ at: m.index, name: m[0] })))
    .toSorted((a, b) => a.at - b.at)
    .map(m => m.name)
}

/** Every file under `dir`, sorted, leaving out folders named in `skip` (at any depth). A missing `dir` is an error. */
function files(dir: string, skip = new Set<string>()): string[] {
  if (!existsSync(dir)) throw new Error(`no ${dir}: run the build first`)
  return readdirSync(dir, { withFileTypes: true })
    .filter(e => !(e.isDirectory() && skip.has(e.name)))
    .flatMap(e => (e.isDirectory() ? files(join(dir, e.name), skip) : [join(dir, e.name)]))
    .toSorted()
}
