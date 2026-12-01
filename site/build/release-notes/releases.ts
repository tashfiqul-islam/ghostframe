// The release notes, read from release-please's CHANGELOG.md text (ADR 0019). Git supplies counts (build/site-data) and
// the release doc the prose (release-doc.ts, ADR 0034); every change row on the release notes page comes from here.
import type { ReleaseDoc } from './release-doc'
import { words } from '../../src/content/words'

export interface Change {
  /** The commit's scope, or null for a commit release-please wrote with none. */
  scope: string | null
  text: string
  pullRequest: number | null
  commit: string
}
export interface Group {
  name: string
  changes: Change[]
}
export interface Release {
  version: string
  date: string
  groups: Group[]
}

/** Whether a release is tagged `v<version>`: the newest tagged one is the latest, an older one shows its date alone. */
export type ReleaseState = { kind: 'untagged' } | { kind: 'latest'; date: string } | { kind: 'dated'; date: string }

/** A release's range in git: its first-parent commits, and their count on every day of the range, zero days included. */
export interface History {
  /** The previous release's tag, or the bootstrap commit's short hash for the first. */
  from: string
  /** The release's tag, or HEAD while it is not tagged. */
  to: string
  commits: number
  /** `release` marks the 7 days ending on the range's last day. */
  perDay: readonly { date: string; count: number; release: boolean }[]
}

/** A release as the page shows it: the changelog's text, its state, its release doc if it has one, and its history. */
export interface ReleaseEntry extends Release {
  state: ReleaseState
  doc: ReleaseDoc | null
  history: History
}

// `## 1.0.0 (2026-11-28)` or `## [1.1.0](compare link) (2026-12-05)`
const releaseHeading = /^## (?:\[(\d+\.\d+\.\d+)\]\([^)]*\)|(\d+\.\d+\.\d+)) \((\d{4}-\d{2}-\d{2})\)$/
const groupHeading = /^### (.+)$/
// `* **scope:** sentence ([#50](link)) ([efc94ae](link))`, the scope and the pull request optional: release-please writes
// a commit with no scope as `* sentence ([efc94ae](link))`, a breaking change's too.
const changeRow = /^\* (?:\*\*([\w-]+):\*\* )?(.+?)(?: \(\[#(\d+)\]\([^)]*\)\))? \(\[([0-9a-f]{7,40})\]\([^)]*\)\)$/

/** Every release in `changelog`, newest first, as written. Throws on a line it cannot read and on no release at all. */
export function readReleases(changelog: string): Release[] {
  const releases: Release[] = []
  for (const line of changelog.split('\n').map(l => l.trimEnd())) {
    if (line === '' || line === '# Changelog') continue
    const heading = releaseHeading.exec(line)
    if (heading) {
      releases.push({ version: (heading[1] ?? heading[2])!, date: heading[3]!, groups: [] })
      continue
    }
    const release = releases.at(-1)
    if (!release) throw new Error(`cannot read changelog line before any release: ${line}`)
    const group = groupHeading.exec(line)
    if (group) {
      release.groups.push({ name: group[1]!, changes: [] })
      continue
    }
    const row = changeRow.exec(line)
    const current = release.groups.at(-1)
    if (!row || !current) throw new Error(`cannot read change row: ${line}`)
    current.changes.push({ scope: row[1] ?? null, text: row[2]!, pullRequest: row[3] ? Number(row[3]) : null, commit: row[4]!.slice(0, 7) })
  }
  if (releases.length === 0) throw new Error('CHANGELOG.md has no release')
  return releases
}

/**
 * The release notes' Atom feed (RFC 4287): one entry per release, its changes as an HTML list. The feed's own updated
 * date (required) is the newest release's, or start (the start of history) when there is none.
 */
export function atomFeed(releases: Release[], origin: string, start: string): string {
  const page = `${origin}/releases/`
  const entries = releases.map(r => {
    const html = r.groups
      .map(
        g => `<h3>${escape(g.name)}</h3><ul>${g.changes.map(c => `<li>${c.scope === null ? '' : `${escape(c.scope)}: `}${escape(c.text)}</li>`).join('')}</ul>`
      )
      .join('')
    return [
      '  <entry>',
      `    <id>${page}#v${r.version}</id>`,
      `    <title>ghostframe ${r.version}</title>`,
      `    <updated>${r.date}T00:00:00Z</updated>`,
      `    <link rel="alternate" href="${page}#v${r.version}"/>`,
      `    <content type="html">${escape(html)}</content>`,
      '  </entry>'
    ].join('\n')
  })
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<feed xmlns="http://www.w3.org/2005/Atom">',
    `  <id>${page}</id>`,
    '  <title>ghostframe release notes</title>',
    `  <updated>${releases[0]?.date ?? start}T00:00:00Z</updated>`,
    `  <link rel="self" href="${page}feed.xml"/>`,
    `  <link rel="alternate" href="${page}"/>`,
    '  <author><name>ghostframe</name></author>',
    ...entries,
    '</feed>',
    ''
  ].join('\n')
}

function escape(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/**
 * A changelog group's key: the slug its part id (`v<version>-<key>`), rail link, picker option, section, filter chip and
 * `?show=` value all carry. release-please writes headings such as `⚠ BREAKING CHANGES` and `Bug Fixes`; a key holds no
 * space and needs no percent-encoding in a fragment. Throws on a name that leaves no key.
 */
export function groupKey(name: string): string {
  const key = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  if (key === '') throw new Error(`changelog group "${name}" has no letter or digit to key it by`)
  return key
}

export interface FilterChip {
  /** The group the chip shows, or null for every change. */
  group: string | null
  /** Its data-filter and ?show= value: the group's key, or `all`. */
  key: string
  label: string
  count: number
}

/**
 * What the release notes page shows beyond the releases themselves: the filter chips, counted, its feed, and each
 * release's change rows counted (the notes, in the order of `releases`).
 */
export function releaseNotesPage(releases: ReleaseEntry[]): { chips: FilterChip[]; feed: string; notes: number[] } {
  // No release (no changelog outside CI): nothing to filter, so not even ALL.
  if (releases.length === 0) return { chips: [], feed: '/releases/feed.xml', notes: [] }
  const groups = releases.flatMap(r => r.groups)
  const names = [...new Set(groups.map(g => g.name))]
  const count = (name: string | null) => groups.filter(g => name === null || g.name === name).reduce((n, g) => n + g.changes.length, 0)
  const chips = [
    { group: null, key: 'all', label: 'ALL', count: count(null) },
    ...names.map(name => ({ group: name, key: groupKey(name), label: name.toUpperCase(), count: count(name) }))
  ]
  const keys = chips.map(c => c.key)
  if (new Set(keys).size !== keys.length) throw new Error(`two filter chips share a key: ${keys.join(', ')}`)
  const notes = releases.map(r => r.groups.reduce((n, g) => n + g.changes.length, 0))
  return { chips, feed: '/releases/feed.xml', notes }
}

// Every date here is a day in git's committer dates (`%cs`), read and written in UTC so no time zone moves it.
const dayOf = (date: string, options: Intl.DateTimeFormatOptions) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', ...options })

/** A day as the release notes print it: `18 Nov 2026`. */
export function formatDay(date: string): string {
  return dayOf(date, { day: 'numeric', month: 'short', year: 'numeric' })
}

/** A history's days as a span of the calendar: `18 to 28 November 2026`, `30 November to 1 December 2026`. */
export function roadRange(history: History): string {
  const first = history.perDay[0]
  const last = history.perDay.at(-1)
  if (!first || !last) throw new Error(`the history ${history.from}..${history.to} has no day`)
  const full = (date: string) => dayOf(date, { day: 'numeric', month: 'long', year: 'numeric' })
  if (first.date === last.date) return full(first.date)
  const [y1, m1] = first.date.split('-')
  const [y2, m2] = last.date.split('-')
  const start = y1 !== y2 ? full(first.date) : m1 !== m2 ? dayOf(first.date, { day: 'numeric', month: 'long' }) : dayOf(first.date, { day: 'numeric' })
  return `${start} ${words.releaseNotes.road.to} ${full(last.date)}`
}

/** The road chart's accessible name: the range, then every day with its count (Releases-1440's `aria-label`). */
export function roadLabel(history: History): string {
  const days = history.perDay.map(d => `${dayOf(d.date, { day: 'numeric', month: 'short' })} ${d.count}`)
  return `${words.releaseNotes.road.perDay}, ${roadRange(history)}: ${days.join(', ')}.`
}
