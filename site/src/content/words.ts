// The site's words. One string wherever it fits both widths; where a phone really needs fewer words, the entry
// carries a `short` variant too, and <Words> renders both with CSS showing one (display: none, so screen readers and
// search engines read only the one shown). No JavaScript, no layout shift. Facts (versions, commands) never live here:
// they come from build/site-data. Where a sentence states one, it holds a `{slot}` the piece fills from siteData().facts
// (or renders as <StatusLineNeeds> for `{runtime}`); `{fullLast}` is facts.paneWidths.full - 1, `{hotLast}` is
// facts.eyeThresholds.hot - 1. A heading is its lines, as the 1440 board breaks them. Story numbers (the demo's drawing,
// the sample readings) are session.ts `samples`.
import type { Mark } from '#build/facts/facts'

export type Wording = string | { text: string; short: string }

/** Anything words holds: a wording, a list, or a record of them. */
type Entry = Wording | readonly Entry[] | { readonly [key: string]: Entry }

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
    skip: 'Skip to content',
    // The landing page's Markdown copy, linked with rel="alternate".
    markdown: 'ghostframe, as Markdown'
  },
  // The Markdown copy's own lines (src/content/twin.ts); everything else in it is the page's words.
  twin: {
    version: 'Version {version}, {licence} licence. Source: {repository}',
    runtime: 'The status line',
    columns: ['Where', 'Mark', 'Note'],
    more: "The README's other commands"
  },
  // The share cards' text and alt text, from the brand kit's head.html (docs/design/brand/head.html:11-26). The title is
  // the page's own; on the landing page it is head.html's.
  social: {
    siteName: 'ghostframe',
    description: 'A redesigned chat UI and a live status line for Claude Code, in one plugin.',
    ogImageAlt: 'The ghostframe mascot, a hooded skull with glowing gold eyes, beside the ghostframe wordmark.',
    xImageAlt: 'The ghostframe mascot beside the ghostframe wordmark.'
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
  // From here to `faq`: the handoff's content.ts `hero` and `sections`, with the short forms the 390 boards print
  // (handoff-vs-export rows 15 to 17). The hero's command is facts.statusLineCommand.
  hero: {
    heading: ['The cockpit', 'for Claude Code.'],
    lede: 'A redesigned chat UI and a live status line, in one plugin. It runs inside your own session.',
    primary: 'Install',
    secondary: { text: 'View source', short: 'Source' },
    // Page-390-a, under the command: the status line's one-line fallback.
    narrow: 'under {oneLine} cols, one plain line',
    railNote: 'sample session',
    // Page-1440-a: the hero mascot's alt text.
    mascot: 'The ghostframe mascot, seen through the frame',
    // The frame's labels (D-hero, Page-1440-a): over it, beside it and under it; at 390 the pair over it (Page-390-a).
    frame: { text: '72 cols · follows the cursor', short: 'frame · 36 × 14' },
    rows: '28 rows',
    inside: { text: 'vector inside', short: 'holds on the eyes' },
    // The readouts (HANDOFF 6.1): the frame's own cell, and the pointer's cell or, with no pointer, off the grid.
    readout: 'col {col} · row {row}',
    pointer: 'ptr col {col} · row {row}',
    offGrid: 'ptr · off grid',
    // The stage's corner labels (D-hero, Page-1440-a).
    tty: 'tty 180 × 56',
    grid: 'text outside · 8 × 16'
  },
  // The boot curtain (HANDOFF 10.1; the handoff's content.ts `boot` and Boot.dc.html): its log and the text its hex
  // dump encodes. {version} is facts.version, {tty} the hero's tty label, {cells} the glyph field's cells (field.json)
  // and {command} facts.statusLineCommand.
  boot: {
    header: 'ghostframe {version} · {tty}',
    command: 'ghostframe --attach',
    lines: ['reading the grid', 'resolving {cells} cells', 'docking the frame', 'waking the ghost'],
    ok: 'ok',
    dump: 'ghostframe: the cockpit for Claude Code. {command}. runs inside your own session. '
  },
  anatomy: {
    name: 'anatomy',
    count: '5 parts',
    heading: ['A ghost', 'in the frame.'],
    lede: 'A plugin that changes how Claude Code looks and feels in your terminal. Two parts, one window.',
    parts: [
      { key: 'A', name: 'timeline', text: { text: 'every step, in order, with its timing', short: 'every step, with its timing' } },
      { key: 'B', name: 'conversation', text: { text: 'your messages and the answers, nothing else', short: 'messages and answers' } },
      { key: 'C', name: 'pane', text: { text: 'timeline, files, sources, todo, agents', short: 'five tabs of the work behind it' } },
      { key: 'D', name: 'status line', text: { text: 'context, 5-hour and week, in two rows', short: 'three budgets, two rows' } },
      { key: 'E', name: 'ghost', text: { text: 'six cells; its eyes show the pressure', short: 'six cells; eyes show pressure' } }
    ],
    // The schematic's labels (Page-1440-a, Page-390-a). `{cols}`: facts.paneDock.full; `{paneCols}`: the drawing's pane
    // width, samples.schematic.paneCols.
    cols: '{cols} cols',
    pane: { text: 'pane · {paneCols} cols', short: 'pane · {paneCols}' },
    scale: 'drawn to scale · 1 col = 5 px · 1 row = 9 px',
    statusRows: 'status line · 2 rows'
  },
  demo: {
    name: 'live session',
    count: 'scripted',
    heading: ['Watch one turn.'],
    lede: { text: 'A scripted session on the real cell grid. The tabs respond.', short: 'Cropped to the conversation. Swipe for the pane.' },
    grid: '160 cols · 41 rows',
    pause: 'Pause',
    // Page-390-a has no Replay (handoff-vs-export row 17).
    replay: 'Replay',
    readAsText: 'Read as text',
    progress: 'step {step} of {steps} · tabs respond',
    conversation: 'conversation',
    pane: 'pane',
    swipe: '{at} of {of} · swipe',
    // The names of the 390 view switch (Page-390-a: aria-label "Demo view"), the pane's tab row and the box the 390 crop
    // scrolls in (HANDOFF 7.1: "a label").
    views: 'Demo view',
    paneTabs: 'Pane tabs',
    cropLabel: 'The scripted session, as the terminal prints it'
  },
  features: {
    name: 'cockpit',
    count: '5 parts',
    // One line at 1440, two at 390 (Page-1440-a, Page-390-a).
    heading: ['Cockpit,', 'piece by piece.'],
    items: [
      { name: 'The turn timeline', keys: [{ text: 'turn header: clock time, number', short: 'turn header' }, 'thinking, collapsed', 'receipt'] },
      { name: 'The docked pane', keys: ['five tabs; this one is Files', 'totals for the turn', 'changed by an agent'] },
      {
        name: 'Receipts and failure cards',
        keys: [
          'receipt, done',
          'receipt, failed',
          { text: 'what is still failing, and where', short: 'what is still failing' },
          { text: "next step, in Claude's words", short: 'next step' }
        ]
      },
      { name: 'Rewind', keys: ['the turn you land on is labelled'] },
      { name: 'Fallback', keys: ['the whole turn as one node', 'failure row', { text: 'live step, with its tree', short: 'live step' }] }
    ]
  },
  // `{busy}` and `{hot}` are facts.eyeThresholds.
  statusLine: {
    name: 'status line',
    count: '2 rows',
    heading: ['Three budgets.', 'One glance.'],
    lede: 'Drag the handle. Tile, ghost and mascot change at the same two thresholds.',
    sliderLabel: 'context usage · set by the handle',
    // The range's accessible name (HANDOFF 7.2); the caption above is its visible label (handoff-vs-export:94-96).
    sliderName: 'Context usage',
    // Page-1440-a only: the three states beside the slider.
    thresholds: [
      { range: 'under {busy}', text: 'calm. Teal meter, green eyes.' },
      { range: '{busy} to {hotLast}', text: 'busy. Amber meter and tile.' },
      { range: 'from {hot}', text: 'hot. The tile says what happens next.' }
    ],
    // Both boards: the eyes' legend.
    eyes: [
      { range: 'under {busy}%', text: 'green eyes' },
      { range: '{busy} to {hotLast}%', text: 'amber eyes' },
      { range: 'from {hot}%', text: 'red eyes' }
    ],
    tileNote: 'edge and surface = status · white block = even pace',
    pressure: 'the same line under pressure',
    // `{pr}` and `{contextAt}` (the context tile's note): samples.pressure.
    pr: 'PR #{pr}',
    prState: 'changes requested',
    pressureNotes: ['at {contextAt}%', 'ahead', '']
  },
  ghost: {
    name: 'mascot to ghost',
    // At 390 the count alone, as the compatibility block's: in JetBrains Mono the whole label and its range run 16 px past
    // the column (handoff-vs-export, fix wave item 18).
    count: { text: '3 stages', short: '3' },
    heading: ['The terminal can only draw text.', 'So the ghost becomes text.'],
    // Each still's name, its size and, as the board's alt text names it, its art.
    stages: [
      { name: 'vector', size: { text: 'viewBox 1000 × 1241', short: '1000 × 1241' }, art: 'The vector mascot' },
      { name: 'text', size: '140 × 87 cells', art: 'The mascot drawn in mono glyphs' },
      { name: 'ghost', size: { text: '6 × 2 cells · 6 × 4 pixels', short: '6 × 2 cells' }, art: 'Pixel ghost' }
    ],
    arrows: ['quantise', 'reduce']
  },
  // The commands are facts.commands, the status line's command and facts.undoCommand. The runtime's row is
  // <StatusLineNeeds>; the other rows fill from facts.claudeCode, facts.iconsOption, facts.colour and facts.paneWidths.
  install: {
    name: 'install',
    count: '3 steps',
    heading: ['Install.'],
    steps: ['Add the plugin', 'Install the status line', 'Set the line height to 1.5'],
    chain: ['shows the diff', 'asks first', 'backs up', 'writes one key'],
    // The terminal tabs' name (Page-1440-b: `role="tablist" aria-label="Terminal"`).
    terminal: 'Terminal',
    tabs: [
      {
        id: 'windows-terminal',
        label: { text: 'Windows Terminal', short: 'Win Terminal' },
        lines: [
          { text: 'Settings › your profile › Appearance › Line height 1.5', short: 'Profile › Appearance › Line height 1.5' },
          'stored as font.cellHeight'
        ]
      },
      { id: 'vs-code', label: 'VS Code', lines: ['Settings › terminal.integrated.lineHeight', 'set it to 1.5'] },
      { id: 'other', label: 'Other', lines: ["Set the terminal's line height, or cell height, to 1.5.", 'Drawn and checked in GeistMono Nerd Font 11.5.'] }
    ],
    needs: 'What it needs',
    claudeCode: { key: 'Claude Code', value: { text: '{from} to below {below} · dormant outside it', short: '{from} to below {below}' } },
    runtime: 'on your PATH · status line only',
    font: { key: 'Font', value: { text: 'a Nerd Font for icons · or {iconsOption} off', short: 'a Nerd Font · or {iconsOption} off' } },
    colour: { key: 'Colour', value: { text: '{depth} · falls back to {fallback} · honours {noColor}', short: '{depth} · falls back to {fallback}' } },
    width: 'Width, in columns',
    widths: [
      { range: 'under {oneLine}', text: { text: 'one plain line', short: 'one line' } },
      { range: { text: '{oneLine} to {fullLast}', short: '{oneLine}–{fullLast}' }, text: 'narrow' },
      { range: { text: '{full} and up', short: '{full} up' }, text: { text: 'the full line', short: 'full' } }
    ],
    undo: 'Undo it',
    undoNote: 'restores the entry you had before',
    after: 'after the copy, the meters draw in segment by segment'
  },
  // The marks are facts.compatibility; these are the rows' names and notes, in the board's order.
  compatibility: {
    name: 'compatibility',
    // `{count}`: the rows rendered.
    count: { text: '{count} environments', short: '{count}' },
    heading: ['Where it runs.'],
    lede: {
      text: 'Wherever the official Claude Code CLI runs. The marks say how far each has been checked.',
      short: 'Wherever the official Claude Code CLI runs.'
    },
    // The board's rows: its labels, each naming the surface in facts.compatibility that gives its mark and note
    // (compatibility.ts). The board's Git Bash row has no surface in the guide, so it is left out.
    rows: [
      { label: 'Windows 11 · Windows Terminal', surface: 'Windows Terminal (PowerShell, cmd)' },
      { label: 'macOS', surface: 'macOS' },
      { label: 'Linux · Ubuntu', surface: 'Linux' },
      { label: { text: 'VS Code and Cursor terminals', short: 'VS Code, Cursor' }, surface: 'VS Code and Cursor integrated terminals' },
      { label: { text: 'JetBrains terminals', short: 'JetBrains' }, surface: 'JetBrains IDE terminals' },
      { label: { text: 'Orca and other terminal-hosting IDEs', short: 'Orca and similar IDEs' }, surface: 'Terminal-hosting tools such as Orca' },
      {
        label: { text: 'OpenCode, Codex and other agent harnesses', short: 'OpenCode, Codex and others' },
        surface: 'OpenCode, Codex, Cline, OpenClaw or Goose'
      }
    ],
    // A row whose surface has no Notes cell in the guide says what its mark means.
    notes: {
      TESTED: { text: 'Checked live.', short: 'checked live' },
      'CI ONLY': { text: 'Tests run in CI.', short: 'tests in CI' },
      UNTESTED: { text: 'No live check yet.', short: 'no live check yet' },
      'DOES NOT RUN': { text: 'It needs the official Claude Code CLI.', short: 'needs the Claude Code CLI' }
    } satisfies Record<Mark, { text: string; short: string }>
  },
  howItWorks: {
    name: 'architecture',
    count: '2 paths',
    heading: ['How it works.'],
    lede: 'Two paths out of one session.',
    checked: { text: 'checked against the code · hooks/ and statusline/', short: 'checked against the code' },
    paths: [
      [
        { name: 'claude code', text: 'your session' },
        { name: 'engine hooks', text: 'what the agent did' },
        { name: 'store', text: 'one record per turn' },
        { name: 'renderers', text: { text: 'text on the cell grid', short: 'text on the grid' } },
        { name: 'timeline · pane', text: 'Cockpit' }
      ],
      [
        { name: 'claude code', text: 'the same session' },
        { name: { text: 'statusLine command', short: 'statusLine cmd' }, text: { text: 'bundled, run by {runtime}', short: 'run by {runtime}' } },
        { name: 'status line', text: 'under the prompt' }
      ]
    ]
  },
  // The statement is facts.privacy.statement.
  privacy: {
    name: 'privacy',
    count: '1 statement',
    heading: ['Privacy.'],
    checked: 'checked against the code · no network calls',
    diagram: ['your machine', 'claude code session', 'ghostframe', 'draws · does not send']
  },
  // The questions are faq.ts.
  faq: {
    name: 'faq',
    count: '7 questions',
    heading: ['Questions.'],
    // The sign at a question's end (Page-1440-b): minus while its answer shows, plus while it is hidden.
    open: '−',
    closed: '+'
  },
  // The command block's copy button (HANDOFF, the install section): its name, its three labels, and what it says.
  copy: {
    label: 'Copy the command',
    // The tooltip over the button on a fine pointer's hover (Components: "version chip · tooltip").
    tooltip: 'Copies the command',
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
    // The Markdown copy's link title (rel="alternate"); the copy's H1 is the feed's title.
    markdown: 'Release notes, as Markdown',
    // The header, the filter bar and the road chart (Releases-1440, Releases-390). The version, counts, dates and
    // compare range are facts from site data, never words.
    heading: ['Every change,', 'on the record.'],
    lede: {
      text: 'What shipped in each version of ghostframe, newest first. The notes are written from the commits on main.',
      short: 'What shipped in each version of ghostframe, newest first. Written from the commits on main.'
    },
    // With no changelog (outside CI) the page has no release to show.
    empty: 'No release yet.',
    band: 'releases',
    version: 'version',
    versions: 'versions',
    frame: 'latest version',
    states: { untagged: 'on main · not tagged yet', latest: 'latest' },
    commits: 'commits',
    notes: 'in the notes',
    // Read between the compare range's two ends, where the frame draws an arrow (aria-hidden).
    rangeTo: 'to',
    feedLink: 'Atom feed',
    github: { text: 'Releases on GitHub', short: 'Releases' },
    road: {
      title: 'The road to',
      perDay: 'Commits per day on main',
      to: 'to',
      gold: 'Gold is the release week.',
      days: 'days'
    },
    filters: 'Filter changes',
    order: 'newest first',
    hint: { before: 'press', key: 'f', after: 'to filter' },
    // The control beside the hint that turns the f key off and on (plan ruling 9; WCAG 2.1.4).
    filterKey: { label: 'f key', on: 'on', off: 'off' },
    // One release's entry (Releases-1440, Releases-390; HANDOFF 16, step 4): the rail's name and its parts, in the
    // entry's order. Group names come from the changelog, the rest of the text from the release doc.
    entry: {
      title: 'ghostframe',
      compare: 'compare',
      rail: 'Parts of',
      picker: 'Jump to a part of',
      highlights: 'Highlights',
      also: 'Also in',
      requirements: 'Requirements',
      limits: 'Known limits',
      install: 'Install',
      start: 'start of history',
      changes: 'changes',
      show: '+ show',
      hide: '- hide'
    }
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
    // At 390 the frame is the 390 hero's 36 x 14 cells (no 390 board for the 404; owner, 2026-11-30).
    frame: { text: '52 cols · searching', short: '36 cols · searching' },
    readout: 'col {col} · row {row}'
  },
  // The status rail's empty state (NotFound artboard; the first line is content.ts `notFound.rail`). The tiles take
  // the status line's names; a tile with no reading shows a dash.
  statusRail: {
    empty: 'the slot is empty · nothing to report',
    context: 'context',
    fiveHour: '5-hour',
    week: 'week',
    none: '—',
    unknown: '{tile}: unknown',
    // A reading (Page-1440-a, Components "status tile"): a meter's text value, its tone at each eye state (the status
    // section's live region says the tone when the slider crosses a threshold), and a tile's reset; at 390, the one plain line's short names (Page-390-a; HANDOFF section 9).
    reading: '{value}%, {tone}',
    readingReset: '{value}%, {tone}, resets {when}',
    calm: 'calm',
    busy: 'busy',
    hot: 'hot',
    reset: '↻ {when}',
    line: { context: 'ctx', fiveHour: '5h', week: 'wk' }
  }
} satisfies Record<string, Record<string, Entry | readonly NavLink[]>>
