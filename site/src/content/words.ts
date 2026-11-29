// The site's words. One string wherever it fits both widths; where a phone really needs fewer words, the entry
// carries a `short` variant too, and <Words> renders both with CSS showing one (display: none, so screen readers and
// search engines read only the one shown). No JavaScript, no layout shift. Facts (versions, commands) never live here:
// they come from build/site-data.

export type Wording = string | { text: string; short: string }

/** The nav link of a page: the `current` prop of Page.astro. */
export type NavKey = 'cockpit' | 'status-line' | 'install' | 'releases'

interface NavLink {
  key: NavKey
  n: string
  label: string
  /** The menu sheet's longer name, where it has one. */
  long?: string
  href: string
}

/** The 404's heading, broken where the NotFound artboard breaks it. */
export const notFoundLines = ['Nothing in', 'this frame.'] as const

export const words = {
  // From the handoff's content.ts `nav`. Docs and Source link to the repository fact, never to a string here.
  nav: {
    label: 'Site',
    dockedLabel: 'Site, docked',
    home: 'ghostframe, home',
    links: [
      { key: 'cockpit', n: '01', label: 'Cockpit', href: '/#cockpit' },
      { key: 'status-line', n: '02', label: 'Status line', href: '/#status-line' },
      { key: 'install', n: '03', label: 'Install', href: '/#install' },
      { key: 'releases', n: '04', label: 'Releases', long: 'Release notes', href: '/releases/' }
    ],
    docs: 'Docs',
    source: 'Source on GitHub',
    sourceShort: 'Source',
    install: { label: 'Install', href: '/#install' },
    // Label in Name (WCAG 2.5.3): the name starts with the chip's visible text.
    versionLabel: 'v{version}, release notes',
    row: 'ROW',
    menu: { open: 'Open the menu', close: 'Close the menu', title: 'menu · 4 sections', hint: 'esc closes · focus stays inside' }
  },
  landing: {
    title: 'ghostframe: the cockpit for Claude Code',
    description: 'A Claude Code plugin: a turn timeline, a docked pane and a status line.'
  },
  page: {
    skip: 'Skip to content'
  },
  titleBlock: {
    file: 'file',
    rows: 'rows',
    to: 'to'
  },
  // From the handoff's content.ts `footer` and `site.disclaimer`. The links reuse the nav's words; the licence and
  // version fill in from the facts.
  footer: {
    label: 'colophon',
    project: 'project',
    page: 'on this page',
    print: 'small print',
    licence: '{licence} licence.',
    disclaimer: 'Not affiliated with Anthropic.',
    version: 'ghostframe v{version}',
    wordmark: 'ghostframe',
    caption: { text: 'lattice · 16 px cell · lit by the cursor', short: 'the light follows your thumb' },
    cols: '160 cols',
    motionSwitch: 'ambient motion',
    motionOn: 'on',
    motionOff: 'off'
  },
  demo: {
    name: 'live session',
    count: 'scripted',
    lede: { text: 'A scripted session on the real cell grid. The tabs respond.', short: 'Cropped to the conversation. Swipe for the pane.' }
  },
  // The command block's copy button (HANDOFF, the install section): its name, its three labels, and what it says.
  copy: {
    label: 'Copy the command',
    idle: 'COPY',
    copied: 'COPIED ✓',
    blocked: 'SELECTED',
    saidCopied: 'Copied to the clipboard.',
    saidBlocked: 'The clipboard is blocked. The command is selected; copy it with your keyboard.'
  },
  releaseNotes: {
    title: 'Release notes · ghostframe',
    feed: 'ghostframe release notes',
    description: 'Every ghostframe release, newest first.',
    heading: 'Release notes',
    filters: 'Show changes'
  },
  // From the handoff's content.ts `notFound`; the label over the frame and the readout from the NotFound artboard. The
  // exits reuse the nav's words; Source links to the repository fact.
  notFound: {
    title: 'Not found · ghostframe',
    description: 'This page is not here.',
    heading: notFoundLines.join(' '),
    command: 'cd /that-page',
    error: '× no such page',
    code: '404',
    detail: 'no such page',
    text: 'The ghost wandered off the grid. Move the frame to find it, or pick a way out.',
    exits: 'Ways out',
    home: 'Home',
    found: 'found. take me home',
    frame: '52 cols · searching',
    readout: 'col {col} · row {row}'
  },
  // The status rail's empty state (NotFound artboard; the first line is content.ts `notFound.rail`). The tiles take
  // the status line's names; a tile with no reading shows a dash.
  statusRail: {
    empty: 'the slot is empty · nothing to report',
    docked: 'docked for the whole visit',
    context: 'context',
    fiveHour: '5-hour',
    week: 'week',
    none: '—',
    unknown: '{tile}: unknown'
  }
} satisfies Record<string, Record<string, Wording | readonly NavLink[] | Record<string, Wording>>>
