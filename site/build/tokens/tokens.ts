// The design tokens live in src/styles/tokens.css, the first viewport's and those two or more sections share, inline
// in every page; in src/styles/tokens/<group>.css, the tokens only one below-fold section uses, carried in that
// group's stylesheet (build/css/below-fold.ts); and in src/styles/page-tokens/<page>.css, the tokens only one page's
// first viewport uses, inline on that page alone (PAGE_TOKENS). These read them, so tests and build checks see the same values the
// browser does, and nothing else holds a copy.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * The pages with a token file of their own (src/styles/page-tokens/<page>.css): the tokens only that page's first
 * viewport uses. The page's component imports the file, so it is inline on that page alone, and only the modules that
 * build the page (paths inside site/) may use its tokens.
 */
export const PAGE_TOKENS: Record<string, RegExp> = {
  releases: /^src\/(?:release-notes|pages\/releases)\//,
  landing: /^src\/(?:motion\/BootCurtain|pages\/index)\.astro$/
}

/** The token files of the site/ folder `site`, as paths inside it: tokens.css, each group's file, each page's file. */
export function tokenFiles(site: string): string[] {
  const own = (folder: string) => {
    const dir = join(site, 'src', 'styles', folder)
    return existsSync(dir)
      ? readdirSync(dir)
          .filter(f => f.endsWith('.css'))
          .toSorted()
          .map(f => `src/styles/${folder}/${f}`)
      : []
  }
  return ['src/styles/tokens.css', ...own('tokens'), ...own('page-tokens')]
}

/** Every token the site declares, across its token files. */
export function readSiteTokens(site: string): Map<string, string> {
  return new Map(tokenFiles(site).flatMap(path => [...readTokens(readFileSync(join(site, path), 'utf8'))]))
}

const declaration = /(--[\w-]+)\s*:\s*([^;}]+)/g
const use = /var\(\s*(--[\w-]+)/g

/** Every custom property declared in `css`, name to value (lower-cased, trimmed). Later declarations win. */
export function readTokens(css: string): Map<string, string> {
  const tokens = new Map<string, string>()
  for (const [, name, value] of stripComments(css).matchAll(declaration)) tokens.set(name!, value!.trim().toLowerCase())
  return tokens
}

/** The custom properties `css` uses with var() that neither `tokens` nor `css` itself declares, in order of first use. */
export function undeclaredTokens(css: string, tokens: Map<string, string>): string[] {
  const local = readTokens(css)
  const missing = new Set<string>()
  for (const [, name] of stripComments(css).matchAll(use)) if (!tokens.has(name!) && !local.has(name!)) missing.add(name!)
  return [...missing]
}

// Spacing, offsets and type, whose values come from tokens.css (site/AGENTS.md: a new value is a new token).
const SCALED = /^(?:(?:padding|margin|inset)(?:-[a-z-]+)?|gap|row-gap|column-gap|top|left|right|bottom|font|font-size|font-weight)$/
const DECLARATION = /([a-z-]+)\s*:\s*([^;{}]+)(?=[;}])/g
const PX = /(?<![\w.-])-?\d*\.?\d+px\b/g
// A hairline (1 px either way) and zero are not design values.
const NOT_A_VALUE = new Set(['1px', '-1px', '0px'])
const WEIGHT = /(?<![\w.-])[1-9]00(?![\w.%-])/g
const COLOUR = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/gi

/**
 * The raw design values in `css`, one finding each, in order: a px length in a spacing, offset or type property
 * (padding, margin, gap, inset, top, left, right, bottom, font-size, font and its weight), a numeric font weight, and
 * a colour literal in any property. The rule's exemptions: 1 px, -1 px and 0 px (hairlines and zero); box sizes
 * (width, height, aspect ratio and the like), which are the artboards' own boxes and are not read here; and
 * tokens.css itself, the one place values live, which the caller never passes.
 */
export function rawValues(css: string): string[] {
  const found: string[] = []
  for (const [, property, raw] of stripComments(css).matchAll(DECLARATION)) {
    const value = raw!.trim()
    const literals = SCALED.test(property!)
      ? [
          ...[...value.matchAll(PX)].map(m => m[0]).filter(px => !NOT_A_VALUE.has(px)),
          ...(/^font(?:-weight)?$/.test(property!) ? [...value.matchAll(WEIGHT)].map(m => m[0]) : [])
        ]
      : []
    literals.push(...[...value.matchAll(COLOUR)].map(m => m[0]))
    for (const literal of literals) found.push(`raw ${literal} in "${property}: ${value}"; take it from tokens.css`)
  }
  return found
}

const FINE_POINTER = /^@media\b[^{]*\(\s*hover\s*:\s*hover\s*\)[^{]*\(\s*pointer\s*:\s*fine\s*\)/

/**
 * Each rule in `css` whose selector holds :hover with no `@media (hover: hover) and (pointer: fine)` around it (PR 1's
 * rule): a tap on a touch screen would leave the hover state stuck. Named by its selector, in order.
 */
export function bareHovers(css: string): string[] {
  const text = stripComments(css)
  const found: string[] = []
  const open: string[] = []
  let start = 0
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (char === '{') {
      const prelude = text.slice(start, i).trim().replace(/\s+/g, ' ')
      if (prelude.includes(':hover') && !open.some(p => FINE_POINTER.test(p))) found.push(`${prelude} outside @media (hover: hover) and (pointer: fine)`)
      open.push(prelude)
      start = i + 1
    } else if (char === '}') {
      open.pop()
      start = i + 1
    } else if (char === ';') start = i + 1
  }
  return found
}

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '')
}

// `(max-width: 767px)`, `(min-width: 1024px)`, `(width <= 767px)`, `(width > 900px)`
const mediaWidth = /\((?:(?:max|min)-width\s*:\s*|width\s*[<>]=?\s*)(\d+(?:\.\d+)?px)\)/g

/**
 * The media-query widths in `css` that no `--bp-*` token declares, in order of first use. Custom properties cannot be
 * used inside `@media`, so tokens.css records each breakpoint as a token and this holds every query to them.
 */
export function undeclaredBreakpoints(css: string, tokens: Map<string, string>): string[] {
  const declared = new Set([...tokens].filter(([name]) => name.startsWith('--bp-')).map(([, value]) => value))
  const missing = new Set<string>()
  for (const query of stripComments(css).matchAll(/@media[^{]*/g)) {
    for (const [, width] of query[0].matchAll(mediaWidth)) if (!declared.has(width!)) missing.add(width!)
  }
  return [...missing]
}
