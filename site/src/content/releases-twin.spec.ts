import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readReleaseDoc } from '#build/release-notes/release-doc'
import { type ReleaseEntry, readReleases } from '#build/release-notes/releases'
import { siteData } from '#build/site-data/site-data'
import { QUOTED, UNQUOTED } from '#build/page-text/page-text'
import { releasesMarkdown } from './releases-twin'
import { words } from './words'

const fixture = join(import.meta.dir, '../../build/site-data/fixtures/repo')
const docFile = join(fixture, 'docs/development/releases/1.0.0.md')
const [release] = readReleases(readFileSync(join(fixture, 'CHANGELOG.md'), 'utf8'))
const doc = readReleaseDoc(readFileSync(docFile, 'utf8'), '1.0.0', docFile)
const start = { date: '2026-11-18', commit: '22234d3' }
const entry: ReleaseEntry = {
  ...release!,
  state: { kind: 'latest', date: '2026-11-28' },
  doc,
  history: { from: '128622c', to: 'v1.0.0', commits: 21, perDay: [{ date: '2026-11-28', count: 21, release: true }] }
}
const { facts } = siteData()
const text = releasesMarkdown([entry], facts, start)
const lines = text.split('\n')

describe('the release notes as Markdown', () => {
  test('opens with the title, the description, the release, its state, its counts and the quoted summary', () => {
    expect(lines.slice(0, 12)).toEqual([
      '# ghostframe release notes',
      '',
      '> Every ghostframe release, newest first.',
      '',
      '## 1.0.0 · latest · 28 Nov 2026',
      '',
      '21 commits · 25 in the notes · compare 128622c..v1.0.0',
      '',
      '<!-- quoted -->',
      '',
      'ghostframe is a Claude Code plugin with two parts. **Cockpit** is a redesigned chat UI: the conversation on the left, and the work of each turn on the right, in a pane with its timeline, files, sources, to-do and agents. **The status line** shows the model, the repository, your context and your 5-hour and weekly budgets in two rows, with a ghost whose eyes show the pressure.',
      ''
    ])
  })

  test('opens the quoted block before the summary and closes it after the known limits, before the install block', () => {
    const open = lines.indexOf(QUOTED)
    const close = lines.indexOf(UNQUOTED)
    expect(open).toBeLessThan(lines.indexOf(doc.summary[0]!))
    expect(close).toBeGreaterThan(lines.indexOf(`- ${doc.limits.at(-1)!}`))
    expect(close).toBeLessThan(lines.indexOf('### Install'))
    expect(lines.filter(l => l === QUOTED || l === UNQUOTED)).toEqual([QUOTED, UNQUOTED])
  })

  test("gives the parts in the page's order, one heading per changelog group", () => {
    const headings = [...text.matchAll(/^### (.+)$/gm)].map(m => m[1])
    expect(headings).toEqual(['Highlights', 'Also in 1.0.0', 'Features', 'Fixes', 'Performance', 'Docs', 'Internal', 'Requirements', 'Known limits', 'Install'])
  })

  test('writes a change row as scope, sentence, pull request and short commit', () => {
    expect(text).toContain("- **cockpit:** let tables, code cards and diff cards use a wide left's room (#50, efc94ae)")
    expect(text).toContain('- **cockpit:** Cockpit, the redesigned chat UI (6a07220)')
  })

  test('writes a row with no scope as its sentence alone, a ⚠ BREAKING CHANGES row too', () => {
    const [breaking] = readReleases(readFileSync(join(import.meta.dir, '../../build/release-notes/fixtures/breaking.md'), 'utf8'))
    const md = releasesMarkdown([{ ...entry, ...breaking!, doc: null }], facts, start)
    expect(md).toContain('### ⚠ BREAKING CHANGES\n\n- **statusline:** ')
    expect(md).toContain('\n- drop the old install command (cde3456)\n')
    expect(md).toContain('\n- keep a `README` link working (#181, def4567)\n')
  })

  test("gives the README's install commands, through the status line's, and ends on the start of history", () => {
    const at = lines.indexOf('### Install')
    expect(lines.slice(at, at + 6)).toEqual([
      '### Install',
      '',
      '- `/plugin marketplace add tashfiqul-islam/ghostframe#dist`',
      '- `/plugin install ghostframe@ghostframe`',
      '- `/ghostframe-statusline install`',
      ''
    ])
    expect(text.endsWith('\nstart of history · 18 Nov 2026 · 22234d3\n')).toBe(true)
  })

  // Review Focus 2: with two releases, the install block is the newest's and the start of history the oldest's.
  test('with two releases, puts the install block under the newest alone and the start of history after the oldest alone', () => {
    const newer: ReleaseEntry = { ...entry, version: '1.1.0', doc: { ...doc, also: doc.also.slice(0, 1) } }
    const older: ReleaseEntry = { ...entry, state: { kind: 'dated', date: '2026-11-28' } }
    const two = releasesMarkdown([newer, older], facts, start).split('\n')
    const at = (line: string) => two.flatMap((l, i) => (l === line ? [i] : []))
    expect(at('## 1.1.0 · latest · 28 Nov 2026')).toHaveLength(1)
    expect(at('## 1.0.0 · 28 Nov 2026')).toHaveLength(1)
    expect([...two.join('\n').matchAll(/^### Also in (.+)$/gm)].map(m => m[1])).toEqual(['1.1.0', '1.0.0'])
    const install = at('### Install')
    expect(install).toHaveLength(1)
    expect(install[0]!).toBeLessThan(at('## 1.0.0 · 28 Nov 2026')[0]!)
    expect(at('start of history · 18 Nov 2026 · 22234d3')).toEqual([two.length - 2])
    expect(at(QUOTED)).toHaveLength(2)
    expect(at(UNQUOTED)).toHaveLength(2)
  })

  test('a release with no doc and no change row has no quoted block', () => {
    const bare = releasesMarkdown([{ ...entry, doc: null, groups: [] }], facts, start)
    expect(bare).not.toContain(QUOTED)
    expect(bare).not.toContain(UNQUOTED)
    expect(bare).toContain('\n21 commits · 0 in the notes · compare 128622c..v1.0.0\n\n### Install\n')
  })

  test('says an untagged release is on main and not tagged yet, with no date', () => {
    const untagged = releasesMarkdown([{ ...entry, state: { kind: 'untagged' } }], facts, start)
    expect(untagged).toContain('\n## 1.0.0 · on main · not tagged yet\n')
  })

  // Review Focus 1: no changelog outside CI.
  test('with no release, says so under the title and description', () => {
    expect(releasesMarkdown([], facts, start)).toBe(`# ghostframe release notes\n\n> Every ghostframe release, newest first.\n\n${words.releaseNotes.empty}\n`)
  })
})
