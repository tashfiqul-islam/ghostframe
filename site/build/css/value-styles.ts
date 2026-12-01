// One value style per page (stack.md, render path): the CSP allows no style attribute, so a piece's own numbers (a
// meter's value and pace, a stage's size, the demo's beats, the footer's lattice) go in an inline <style> of custom properties, and every
// distinct one was a hash in the CSP's one 2,000-character line. The build moves them into one <style> at the end of
// <head>, each rule once: one hash per page. Each rule sets custom properties on its own [data-*] value or :root, so
// where it stands in the page changes nothing it styles.

// A block made only of rules that set custom properties on a [data-*] selector or :root. Declarations are split only
// at a ";" (a value cannot hold one), so each block parses one way: no backtracking blow-up (CodeQL js/redos).
const VALUE_BLOCK = /^(?:(?:\[data-[a-z-]+(?:='[^'\]]*')?\]|:root)\{--[a-z-]+:[^{};]*(?:;--[a-z-]+:[^{};]*)*;?\})+$/
const VALUE_RULE = /(?:\[data-[a-z-]+(?:='[^'\]]*')?\]|:root)\{[^{}]*\}/g
const STYLE = /<style>([\s\S]*?)<\/style>/g

/**
 * A built page with the head's adjacent <style> blocks joined into one, in order. Astro inlines each CSS chunk as its
 * own block, and how the build chunks the first viewport's styles shifts as pieces import shared CSS; each block is
 * one more hash in the CSP header every response carries. Adjacent blocks cascade the same as one.
 */
export function joinStyles(html: string): string {
  const headEnd = html.indexOf('</head>')
  if (headEnd < 0) throw new Error('a page has no </head>')
  return html.slice(0, headEnd).replaceAll('</style><style>', '') + html.slice(headEnd)
}

/** A built page with its value blocks merged into one <style> at the end of <head>. */
export function mergeValueStyles(html: string): string {
  const rules = new Set<string>()
  const rest = html.replace(STYLE, (tag, body: string) => {
    if (!VALUE_BLOCK.test(body)) return tag
    for (const [rule] of body.matchAll(VALUE_RULE)) rules.add(rule)
    return ''
  })
  if (rules.size === 0) return html
  const headEnd = rest.indexOf('</head>')
  if (headEnd < 0) throw new Error('a page with value styles has no </head>')
  return `${rest.slice(0, headEnd)}<style>${[...rules].join('')}</style>${rest.slice(headEnd)}`
}
