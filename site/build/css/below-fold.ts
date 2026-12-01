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

// Each group also holds its own tokens, src/styles/tokens/<name>.css, which its component imports: the tokens only that
// section uses ride in its stylesheet, out of the first viewport's inline CSS (build/checks holds each use to its group).
const carried = (name: string, modules: RegExp, before: string): BelowFoldGroup => ({
  name,
  modules: new RegExp(`${modules.source}|[\\\\/]src[\\\\/]styles[\\\\/]tokens[\\\\/]${name}\\.css`),
  before
})

export const BELOW_FOLD: readonly BelowFoldGroup[] = [
  // callout.css is shared with the Cockpit features, which come after the anatomy.
  carried('anatomy', /[\\/]src[\\/](?:anatomy[\\/]|page[\\/]callout\.css)/, '<section id="anatomy"'),
  carried('demo', /[\\/]src[\\/]demo[\\/]/, '<section id="demo"'),
  carried('cockpit', /[\\/]src[\\/]features[\\/]/, '<section id="cockpit"'),
  // The status rail, its tiles and meters stay inline: the hero and the 404 show them in the first viewport.
  carried('status', /[\\/]src[\\/]status-line[\\/]StatusSection\.astro/, '<section id="status-line"'),
  // The ghost's cells, the title block and the status rail stay inline: the first viewport draws them too.
  carried('ghost', /[\\/]src[\\/]mascot[\\/]GhostStages\.astro/, '<section id="ghost"'),
  // The command block and copy button stay inline: the hero draws one. The tooltip's one element sits in this section.
  carried('install', /[\\/]src[\\/](?:install[\\/]Install\.astro|page[\\/]Tooltip\.astro)/, '<section id="install"'),
  carried('compatibility', /[\\/]src[\\/]compatibility[\\/]/, '<section id="compatibility"'),
  // The "checked against the code" badge lives here and the privacy section, after it, shows one too.
  carried('how-it-works', /[\\/]src[\\/]how-it-works[\\/]/, '<section id="how-it-works"'),
  carried('privacy', /[\\/]src[\\/]privacy[\\/]/, '<section id="privacy"'),
  carried('faq', /[\\/]src[\\/]faq[\\/]/, '<section id="faq"'),
  // The motion switch sits in the footer; the boot curtain, also in motion/, covers the hero from the first paint.
  carried('footer', /[\\/]src[\\/](?:footer[\\/]|motion[\\/]MotionSwitch\.astro)/, '<footer class="footer"'),
  // The journey's frame is drawn only once its script has wired it, after the first frame; its dock in the ghost
  // section is hidden until then too, so its styles can arrive last.
  carried('journey', /[\\/]src[\\/]frame[\\/]journey\.css/, '<div class="journey"'),
  // The release notes' entries (one per release) below their inline header and filter bar.
  carried('release', /[\\/]src[\\/]release-notes[\\/](?:Release|ReleaseRail|ChangeRow|Highlight)\.astro/, '<div class="release-entry"')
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
  if (headEnd < 0) throw new Error('a page has no </head>')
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
