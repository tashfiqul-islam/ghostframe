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

  test('gives the install commands on the newest release, and the start of history on the oldest, last', () => {
    for (const command of facts.commands.slice(0, facts.commands.indexOf(facts.statusLineCommand) + 1)) expect(text).toContain(`- \`${command}\``)
    expect(text.endsWith('\nstart of history · 18 Nov 2026 · 22234d3\n')).toBe(true)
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
