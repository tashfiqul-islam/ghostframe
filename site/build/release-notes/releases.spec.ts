import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { type History, type Release, type ReleaseEntry, atomFeed, formatDay, groupKey, readReleases, releaseNotesPage, roadLabel } from './releases'

// The pending 1.0.0 notes as release-please wrote them on the release branch, 2026-11-28.
const pending = readFileSync(join(import.meta.dir, 'fixtures/pending-1.0.0.md'), 'utf8')
// The page model reads only the changelog's part of an entry; the state, doc and history are site data's.
const entries = (releases: Release[]): ReleaseEntry[] =>
  releases.map(r => ({ ...r, state: { kind: 'untagged' }, doc: null, history: { from: '128622c', to: 'HEAD', commits: 0, perDay: [] } }))

// A history of the given days, the range's commits their sum (as site data counts them).
const history = (perDay: History['perDay']): History => ({ from: '128622c', to: 'HEAD', commits: perDay.reduce((n, d) => n + d.count, 0), perDay })

// release-please's own heading for a 	ype!: commit, and a group name with a space (its default "Bug Fixes").
const breaking = readFileSync(join(import.meta.dir, 'fixtures/breaking.md'), 'utf8')

describe('groupKey', () => {
  test('makes a group name a slug: lower case, ASCII letters and digits, words joined by one hyphen', () => {
    expect(['Fixes', 'Bug Fixes', '⚠ BREAKING CHANGES', 'Docs & Build'].map(groupKey)).toEqual(['fixes', 'bug-fixes', 'breaking-changes', 'docs-build'])
  })

  test('throws on a name with no letter or digit, which would leave no key', () => {
    expect(() => groupKey('⚠')).toThrow('⚠')
  })
})

describe('a changelog with a breaking change', () => {
  test("reads release-please's ⚠ BREAKING CHANGES group, and keys every chip by its slug", () => {
    const releases = readReleases(breaking)
    expect(releases[0]!.groups.map(g => g.name)).toEqual(['⚠ BREAKING CHANGES', 'Bug Fixes'])
    // release-please writes a commit with no scope as a row with none: it reads, its scope null.
    expect(releases[0]!.groups.map(g => g.changes.map(c => [c.scope, c.text, c.pullRequest, c.commit]))).toEqual([
      [
        ['statusline', "read the status line's config from its own file", 190, 'abc1234'],
        [null, 'drop the old install command', null, 'cde3456']
      ],
      [
        ['hooks', "keep the turn's receipt when a hook times out", 180, 'bcd2345'],
        [null, 'keep a `README` link working', 181, 'def4567']
      ]
    ])
    // The feed writes a scopeless row as its sentence alone.
    const feed = atomFeed(releases, 'https://site.example', '2026-11-18')
    expect(feed).toContain('&lt;li&gt;drop the old install command&lt;/li&gt;')
    expect(feed).toContain('&lt;li&gt;statusline: read the status line')
    expect(releaseNotesPage(entries(releases)).chips.map(c => [c.key, c.label])).toEqual([
      ['all', 'ALL'],
      ['breaking-changes', '⚠ BREAKING CHANGES'],
      ['bug-fixes', 'BUG FIXES'],
      ['features', 'FEATURES']
    ])
  })
})

describe('readReleases', () => {
  test('reads the first release in the heading form release-please writes without a compare link', () => {
    const [release] = readReleases(pending)
    expect({ version: release?.version, date: release?.date }).toEqual({ version: '1.0.0', date: '2026-11-28' })
  })

  test('keeps the groups in the changelog order, with their change counts', () => {
    const groups = readReleases(pending)[0]!.groups.map(g => [g.name, g.changes.length])
    expect(groups).toEqual([
      ['Features', 3],
      ['Fixes', 13],
      ['Performance', 3],
      ['Docs', 1],
      ['Internal', 5]
    ])
  })

  test('splits a change row into its scope, sentence, pull request and commit', () => {
    const features = readReleases(pending)[0]!.groups[0]!
    expect(features.changes[1]).toEqual({
      scope: 'cockpit',
      text: "let tables, code cards and diff cards use a wide left's room",
      pullRequest: 50,
      commit: 'efc94ae'
    })
  })

  test('reads a change with no pull request', () => {
    expect(readReleases(pending)[0]!.groups[0]!.changes[0]).toEqual({
      scope: 'cockpit',
      text: 'Cockpit, the redesigned chat UI',
      pullRequest: null,
      commit: '6a07220'
    })
  })

  test('reads the heading form with a compare link, newest release first', () => {
    const later =
      '# Changelog\n\n## [1.1.0](https://github.com/o/r/compare/v1.0.0...v1.1.0) (2026-12-05)\n\n### Fixes\n\n* **hooks:** a fix ([#60](https://github.com/o/r/issues/60)) ([abc1234](https://github.com/o/r/commit/abc1234def))\n\n'
    const releases = readReleases(later + pending.replace('# Changelog\n', ''))
    expect(releases.map(r => r.version)).toEqual(['1.1.0', '1.0.0'])
  })

  test('reads a second release in the link form above the pending 1.0.0, newest first', () => {
    const releases = readReleases(readFileSync(join(import.meta.dir, 'fixtures/two-releases.md'), 'utf8'))
    expect(releases.map(r => [r.version, r.date, r.groups.length])).toEqual([
      ['1.1.0', '2026-12-05', 1],
      ['1.0.0', '2026-11-28', 5]
    ])
  })

  test('fails on a changelog with no release, rather than building an empty page', () => {
    expect(() => readReleases('# Changelog\n')).toThrow('CHANGELOG.md has no release')
  })

  test('fails on a change row it cannot read, naming the line', () => {
    expect(() => readReleases('## 1.0.0 (2026-11-28)\n\n### Fixes\n\n* a row with no commit\n')).toThrow('cannot read change row: * a row with no commit')
  })
})

describe('atomFeed', () => {
  test('writes one entry per release with a stable id, linked to the release notes', () => {
    const feed = atomFeed(readReleases(pending), 'https://site.example', '2026-11-18')
    expect(feed).toStartWith('<?xml version="1.0" encoding="utf-8"?>\n<feed xmlns="http://www.w3.org/2005/Atom">')
    expect(feed).toContain('<id>https://site.example/releases/#v1.0.0</id>')
    expect(feed).toContain('<link rel="alternate" href="https://site.example/releases/#v1.0.0"/>')
    expect(feed).toContain('<updated>2026-11-28T00:00:00Z</updated>')
    expect(feed.match(/<entry>/g)).toHaveLength(1)
  })

  test('escapes markup in a change sentence', () => {
    const feed = atomFeed(
      readReleases('## 1.0.0 (2026-11-28)\n\n### Fixes\n\n* **hooks:** keep <b> & friends ([abc1234](https://x/commit/abc1234))\n'),
      'https://site.example',
      '2026-11-18'
    )
    expect(feed).toContain('keep &amp;lt;b&amp;gt; &amp;amp; friends')
  })

  test('with no release (no changelog outside CI) is a valid feed with no entry, updated at the start of history', () => {
    const feed = atomFeed([], 'https://site.example', '2026-11-18')
    expect(feed).toContain('<updated>2026-11-18T00:00:00Z</updated>')
    expect(feed).not.toContain('<entry>')
  })
})

describe('releaseNotesPage', () => {
  test('gives one filter chip for all changes, then one per group in changelog order, each counted', () => {
    expect(releaseNotesPage(entries(readReleases(pending))).chips).toEqual([
      { group: null, key: 'all', label: 'ALL', count: 25 },
      { group: 'Features', key: 'features', label: 'FEATURES', count: 3 },
      { group: 'Fixes', key: 'fixes', label: 'FIXES', count: 13 },
      { group: 'Performance', key: 'performance', label: 'PERFORMANCE', count: 3 },
      { group: 'Docs', key: 'docs', label: 'DOCS', count: 1 },
      { group: 'Internal', key: 'internal', label: 'INTERNAL', count: 5 }
    ])
  })

  test('counts a group across every release', () => {
    const two = readReleases('## 1.1.0 (2026-12-05)\n\n### Fixes\n\n* **hooks:** a ([abc1234](x))\n\n' + pending.replace('# Changelog\n', ''))
    expect(releaseNotesPage(entries(two)).chips.find(c => c.group === 'Fixes')?.count).toBe(14)
  })

  test("counts each release's change rows, the notes its header prints", () => {
    const two = readReleases(readFileSync(join(import.meta.dir, 'fixtures/two-releases.md'), 'utf8'))
    expect(releaseNotesPage(entries(two)).notes).toEqual([1, 25])
  })

  test('names the feed the page links', () => {
    expect(releaseNotesPage(entries(readReleases(pending))).feed).toBe('/releases/feed.xml')
  })

  test('gives no chip at all for no release (no changelog outside CI)', () => {
    expect(releaseNotesPage([])).toEqual({ chips: [], feed: '/releases/feed.xml', notes: [] })
  })
})

describe('formatDay', () => {
  test('writes a date as the page prints it, in UTC', () => {
    expect(formatDay('2026-11-18')).toBe('18 Nov 2026')
    expect(formatDay('2026-12-01')).toBe('1 Dec 2026')
  })
})

describe('roadLabel', () => {
  test('names the range and each day with its count, zero days included', () => {
    const label = roadLabel(
      history([
        { date: '2026-11-18', count: 5, release: false },
        { date: '2026-11-19', count: 0, release: false },
        { date: '2026-11-20', count: 3, release: true }
      ])
    )
    expect(label).toBe('Commits per day on main, 18 to 20 November 2026: 18 Nov 5, 19 Nov 0, 20 Nov 3.')
  })

  test('names both months of a range across a month end', () => {
    const label = roadLabel(
      history([
        { date: '2026-11-30', count: 1, release: true },
        { date: '2026-12-01', count: 2, release: true }
      ])
    )
    expect(label).toBe('Commits per day on main, 30 November to 1 December 2026: 30 Nov 1, 1 Dec 2.')
  })

  test('names both years of a range across a year end', () => {
    const label = roadLabel(
      history([
        { date: '2026-12-31', count: 4, release: true },
        { date: '2027-01-01', count: 1, release: true }
      ])
    )
    expect(label).toBe('Commits per day on main, 31 December 2026 to 1 January 2027: 31 Dec 4, 1 Jan 1.')
  })
})
