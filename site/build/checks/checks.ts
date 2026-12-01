// The checks that run over site/ after the build: every finding names its file and says what is wrong. One entry
// point, so CI, the pre-push hook and a person all run the same rules.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { checkFacts } from '../facts/facts'
import { QUOTED, UNQUOTED, pageText } from '../page-text/page-text'
import { BRAND_FILES, readSiteData } from '../site-data/site-data'
import { BELOW_FOLD } from '../css/below-fold'
import { PAGE_TOKENS, bareHovers, rawValues, readSiteTokens, readTokens, tokenFiles, undeclaredBreakpoints, undeclaredTokens } from '../tokens/tokens'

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
// Where raw values may stand: the token files (tokens.css, each group's src/styles/tokens/<group>.css and each page's
// src/styles/page-tokens/<page>.css), and
// fonts.css, which subset.ts writes (its @font-face descriptors are the font files' own ranges, not styles).
const VALUE_SOURCES = /^src\/styles\/(?:tokens\.css|(?:page-)?tokens\/[\w-]+\.css|fonts\.css)$/
const SKIP = new Set(['dist', 'node_modules', '.astro', 'test-results', 'playwright-report', '.lighthouseci'])

export function checkSite({ site, repo }: Inputs): string[] {
  const { facts, releases, brand } = readSiteData(repo)
  const releaseVersions = releases.map(r => r.version)
  const findings: string[] = []
  const at = (file: string, message: string) => findings.push(`${relative(site, file).replaceAll('\\', '/')}: ${message}`)

  // Text files (llms.txt, the Markdown copy index.md) read as a page: the same facts and the same internal names apply.
  for (const page of files(join(site, 'dist')).filter(f => /\.(html|txt|md)$/.test(f))) {
    const text = readFileSync(page, 'utf8')
    const html = page.endsWith('.html') ? text : textAsPage(text, facts.statusLineNeeds, relative(site, page).replaceAll('\\', '/'))
    for (const finding of checkFacts(html, facts, releaseVersions)) at(page, finding)
    for (const name of internalNames(html)) at(page, `internal name "${name}"`)
    if (page.endsWith('.html')) {
      for (const finding of firstPaintFindings(html)) at(page, finding)
      for (const finding of linkOrderFindings(html, join(site, 'dist'))) at(page, finding)
    }
  }
  const headers = join(site, 'dist', '_headers')
  if (!existsSync(headers)) at(headers, 'missing; build/headers/write.ts writes it')
  else for (const finding of cspFindings(readFileSync(headers, 'utf8'))) at(headers, finding)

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

  const tokens = readSiteTokens(site)
  findings.push(...groupTokenLeaks(site, source))
  for (const file of source.filter(f => /\.(css|astro)$/.test(f))) {
    const css = readFileSync(file, 'utf8')
    for (const name of undeclaredTokens(css, tokens)) at(file, `undeclared token ${name}`)
    for (const width of undeclaredBreakpoints(css, tokens)) at(file, `breakpoint ${width} is not a --bp-* token in tokens.css`)
    if (!VALUE_SOURCES.test(relative(site, file).replaceAll('\\', '/'))) for (const finding of rawValues(styleOf(file, css))) at(file, finding)
    for (const finding of bareHovers(styleOf(file, css))) at(file, finding)
  }
  return findings
}

// A token named in a style (var(--x)) or a script ('--x').
const TOKEN_USE = /var\(\s*(--[\w-]+)|['"`](--[\w-]+)['"`]/g

/**
 * The tokens a module uses that its page may not have: a group's token file rides only in that group's stylesheet
 * (build/css/below-fold.ts), and a page's token file is inline only on the page whose component imports it
 * (PAGE_TOKENS). A token declared only there is missing to tokens.css, to any other group and to any other page. Also
 * a group token file no group carries, a page token file for no known page, and one no component imports.
 */
function groupTokenLeaks(site: string, source: string[]): string[] {
  const findings: string[] = []
  const shared = readTokens(readFileSync(join(site, 'src/styles/tokens.css'), 'utf8'))
  const rel = (file: string) => relative(site, file).replaceAll('\\', '/')
  const inSrc = (file: string) => rel(file).startsWith('src/')
  const code = source.filter(f => inSrc(f) && /\.(astro|ts)$/.test(f)).map(f => readFileSync(f, 'utf8'))
  const only = new Map<string, { path: string; carrier: string; allowed: (file: string) => boolean }>()
  for (const path of tokenFiles(site).slice(1)) {
    const [, folder, name] = /^src\/styles\/(tokens|page-tokens)\/([\w-]+)\.css$/.exec(path)!
    let carrier: string
    let allowed: (file: string) => boolean
    if (folder === 'tokens') {
      if (!BELOW_FOLD.some(g => g.name === name)) findings.push(`${path}: no below-fold group named ${name} carries it (build/css/below-fold.ts)`)
      carrier = `the ${name!} stylesheet`
      allowed = file => BELOW_FOLD.find(g => g.modules.test(file))?.name === name
    } else {
      const modules = PAGE_TOKENS[name!]
      if (!modules) findings.push(`${path}: no page named ${name} in PAGE_TOKENS (build/tokens/tokens.ts)`)
      else if (!code.some(text => text.includes(`page-tokens/${name}.css`)))
        findings.push(`${path}: no component imports it, so no page carries it inline (build/tokens/tokens.ts, PAGE_TOKENS)`)
      carrier = `the ${name!} page`
      // An unknown page is named once above; its tokens' users are not judged against a page no one declared.
      allowed = file => modules?.test(rel(file)) ?? true
    }
    for (const token of readTokens(readFileSync(join(site, path), 'utf8')).keys()) if (!shared.has(token)) only.set(token, { path, carrier, allowed })
  }
  for (const file of source.filter(f => inSrc(f) && /\.(css|astro|ts)$/.test(f) && !/\.(e2e|spec)\.ts$/.test(f))) {
    const text = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    for (const name of new Set([...text.matchAll(TOKEN_USE)].map(m => (m[1] ?? m[2])!))) {
      const declared = only.get(name)
      if (declared && rel(file) !== declared.path && !declared.allowed(file))
        findings.push(`${rel(file)}: ${name} is declared only in ${declared.path}, which only ${declared.carrier} carries; move it to tokens.css`)
    }
  }
  return findings
}
// The render path (docs/design/website/stack.md). On Lighthouse's mobile run (Lantern: 150 ms round trips, HTTP/1.1,
// TCP slow start from 10 segments) first paint waits for the page and every stylesheet linked in <head>; a stylesheet linked in <body>
// loads at Medium priority and does not hold it. The page then arrives in 600 ms up to 14.6 KB, 750 ms up to 43.8 KB,
// and 150 ms more per 30 KB after that, against an FCP that scores 1 only up to about 1074 ms. 40 KB keeps the page in
// two round trips with room for its response headers; 14 KB holds the first viewport's inline styles.
export const PAGE_GZIP_BUDGET = 40 * 1024
export const INLINE_CSS_GZIP_BUDGET = 14 * 1024
// The CSP is one _headers line of at most 2,000 characters (build/headers); every inline script and value style adds a
// hash of about 55. The budget keeps room for about ten more.
const CSP_BUDGET = 1400

/** A page's gzipped bytes and its inline styles' (level 9, as tests/serve.ts serves them to Lighthouse). */
export function firstPaintSizes(html: string): { page: number; styles: number } {
  const styles = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('')
  return { page: Bun.gzipSync(html, { level: 9 }).length, styles: Bun.gzipSync(styles, { level: 9 }).length }
}

/** A page's first-paint findings: a stylesheet linked in <head>, or the page or its inline styles over budget. */
function firstPaintFindings(html: string): string[] {
  const headEnd = html.indexOf('</head>')
  const head = headEnd < 0 ? '' : html.slice(0, headEnd)
  const findings = [...head.matchAll(/<link\b[^>]*>/g)]
    .map(([tag]) => tag)
    .filter(tag => /\brel=["']?stylesheet\b/.test(tag))
    .map(
      tag =>
        `links the stylesheet ${tag.match(/\bhref=["']?([^"'\s>]+)/)?.[1] ?? '(no href)'} in <head>; first paint would wait for it, so below-fold styles link in <body> (build/css/below-fold.ts)`
    )
  const { page, styles } = firstPaintSizes(html)
  if (page > PAGE_GZIP_BUDGET) findings.push(`the page is ${page} bytes gzipped, over its ${PAGE_GZIP_BUDGET}-byte budget (two round trips)`)
  if (styles > INLINE_CSS_GZIP_BUDGET) {
    findings.push(`its inline styles are ${styles} bytes gzipped, over their ${INLINE_CSS_GZIP_BUDGET}-byte budget (first viewport only)`)
  }
  return findings
}

/**
 * A page's body stylesheets linked after the first element they style (ADR 0033). Chrome holds back only the content
 * after a body link, so an element before its stylesheet paints unstyled. A stylesheet styles the elements carrying
 * the scope attributes (data-astro-cid-*) its selectors name.
 */
function linkOrderFindings(html: string, dist: string): string[] {
  const bodyAt = html.indexOf('<body')
  return [...html.matchAll(/<link\b[^>]*>/g)]
    .filter(m => m.index > bodyAt && /\brel=["']?stylesheet\b/.test(m[0]))
    .flatMap(({ 0: tag, index }) => {
      const href = tag.match(/\bhref=["']?([^"'\s>]+)/)?.[1] ?? '(no href)'
      const file = join(dist, href)
      if (!existsSync(file)) return [`links the stylesheet ${href}, which dist/ lacks`]
      const scopes = new Set(readFileSync(file, 'utf8').match(/data-astro-cid-[\w-]+/g))
      const first = [...html.matchAll(/<[a-z][^>]*>/g)].find(el => [...scopes].some(scope => new RegExp(`\\s${scope}[\\s=/>]`).test(el[0])))
      return first && first.index < index
        ? [
            `links the stylesheet ${href} after ${first[0]}, which it styles; Chrome would paint that unstyled, so a below-fold link goes before its section (build/css/below-fold.ts)`
          ]
        : []
    })
}

/** The _headers file's CSP line over its budget. */
function cspFindings(headers: string): string[] {
  const line = headers.split('\n').find(l => l.trimStart().startsWith('Content-Security-Policy:'))
  if (line === undefined) return ['no Content-Security-Policy line']
  return line.length > CSP_BUDGET
    ? [`the CSP line is ${line.length} characters, over its ${CSP_BUDGET}-character budget (one per-page value style, stack.md render path)`]
    : []
}

const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

/**
 * A text file as the page a check reads: its text escaped, each code span a <code> (so its commands are checked as a
 * page's are), and the README's words for what the status line needs marked as that fact, which plain text cannot mark.
 * A runtime named in any other words is still a finding. A `<!-- quoted -->` line and the matching `<!-- /quoted -->`
 * line (the release notes' Markdown copy, plan ruling 13) become a <div data-quoted> around quoted history; an
 * unmatched marker throws, naming the file.
 */
function textAsPage(text: string, statusLineNeeds: string, file: string): string {
  let open = false
  const lines = escape(text)
    .replace(/`([^`\n]+)`/g, '<code>$1</code>')
    .replaceAll(escape(statusLineNeeds), `<span data-fact="status-line-needs">${escape(statusLineNeeds)}</span>`)
    .split('\n')
    .map(line => {
      const marker = line.trim()
      if (marker !== escape(QUOTED) && marker !== escape(UNQUOTED)) return line
      if (open === (marker === escape(QUOTED))) throw new Error(`${file}: unmatched ${marker === escape(QUOTED) ? QUOTED : UNQUOTED} marker`)
      open = !open
      return open ? '<div data-quoted>' : '</div>'
    })
  if (open) throw new Error(`${file}: unmatched ${QUOTED} marker`)
  return lines.join('\n')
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
