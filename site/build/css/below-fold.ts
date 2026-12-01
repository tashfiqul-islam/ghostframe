// Below-fold styles (stack.md, render path): each below-fold section's component styles are built into their own
// hashed stylesheet and linked in <body>, just before that section. Chrome fetches such a link at Medium priority and blocks only the
// content after it, so first paint waits for the page and its inline first-viewport styles alone; Lighthouse's
// simulation (Lantern) leaves the link out of the first-paint graph, which counts a body stylesheet only at VeryHigh.
// astro.config.ts builds each group into its own chunk (codeSplitting) and keeps every other stylesheet inline;
// placeBelowFold then moves the group's link out of <head>, where Astro puts every stylesheet.

export interface BelowFoldGroup {
  /** The chunk's name, and so the start of its stylesheet's file name. */
  name: string
  /** The source modules whose styles the group holds. */
  modules: RegExp
  /** The start of the tag the group's link goes just before. */
  before: string
}

export const BELOW_FOLD: readonly BelowFoldGroup[] = [
  // callout.css is shared with the Cockpit features, which come after the anatomy.
  { name: 'anatomy', modules: /[\\/]src[\\/](?:anatomy[\\/]|page[\\/]callout\.css)/, before: '<section id="anatomy"' },
  { name: 'demo', modules: /[\\/]src[\\/]demo[\\/]/, before: '<section id="demo"' },
  { name: 'cockpit', modules: /[\\/]src[\\/]features[\\/]/, before: '<section id="cockpit"' },
  // The status rail, its tiles and meters stay inline: the hero and the 404 show them in the first viewport.
  { name: 'status', modules: /[\\/]src[\\/]status-line[\\/]StatusSection\.astro/, before: '<section id="status-line"' },
  // The ghost's cells, the title block and the status rail stay inline: the first viewport draws them too.
  { name: 'ghost', modules: /[\\/]src[\\/]mascot[\\/]GhostStages\.astro/, before: '<section id="ghost"' },
  // The command block and copy button stay inline: the hero draws one. The tooltip's one element sits in this section.
  { name: 'install', modules: /[\\/]src[\\/](?:install[\\/]Install\.astro|page[\\/]Tooltip\.astro)/, before: '<section id="install"' },
  { name: 'footer', modules: /[\\/]src[\\/](?:footer|motion)[\\/]/, before: '<footer class="footer"' }
]

/** The below-fold group a built stylesheet belongs to, by its file name: `<group>.<hash>.css`. */
export function groupOf(path: string): BelowFoldGroup | undefined {
  const file = path.split('/').at(-1) ?? ''
  return BELOW_FOLD.find(g => new RegExp(`^${g.name}\\.[\\w-]+\\.css$`).test(file))
}

const STYLESHEET = /<link\b[^>]*\brel=["']?stylesheet\b[^>]*>/g
const HREF = /\bhref=["']?([^"'\s>]+)/

/** A built page with each below-fold stylesheet link moved from <head> to just before its section. */
export function placeBelowFold(html: string): string {
  const headEnd = html.indexOf('</head>')
  const body = html.slice(headEnd)
  if (body.match(STYLESHEET)) throw new Error('a stylesheet link outside <head>: placeBelowFold places only links Astro put in the head')
  let head = html.slice(0, headEnd)
  let placed = body
  for (const tag of head.match(STYLESHEET) ?? []) {
    const href = tag.match(HREF)?.[1] ?? ''
    const group = groupOf(href)
    if (!group) continue
    const at = placed.indexOf(group.before)
    if (at < 0) throw new Error(`${href.split('/').at(-1)} goes before ${group.before}>, which the page lacks`)
    head = head.replace(tag, '')
    placed = placed.slice(0, at) + tag + placed.slice(at)
  }
  return head + placed
}
