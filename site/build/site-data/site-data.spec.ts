import { describe, expect, test } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { JOBS, planOf, runsIn } from '../../../tools/ci/map'
import { BRAND_FILES, GLYPH_INPUTS, SITE_INPUTS, lastChanged, readBunPin, readGlyphInputs, readSiteData } from './site-data'

const fixture = join(import.meta.dir, 'fixtures', 'repo')

describe('readSiteData', () => {
  test('reads the facts and the release notes from one repository', () => {
    const data = readSiteData(fixture)
    expect({ version: data.facts.version, latest: data.releases[0]?.version }).toEqual({ version: '1.0.0', latest: '1.0.0' })
  })

  test('in CI, fails, naming the input, when the changelog is missing', () => {
    const repo = mkdtempSync(join(tmpdir(), 'site-data-'))
    cpSync(fixture, repo, { recursive: true })
    rmSync(join(repo, 'CHANGELOG.md'))
    expect(() => readSiteData(repo, { CI: 'true' })).toThrow('site input CHANGELOG.md is missing')
  })

  // Main has no CHANGELOG.md until release-please's first release; only CI fetches it (ci.yml).
  test('outside CI, a missing changelog reads as no pending release', () => {
    const repo = mkdtempSync(join(tmpdir(), 'site-data-'))
    cpSync(fixture, repo, { recursive: true })
    rmSync(join(repo, 'CHANGELOG.md'))
    const data = readSiteData(repo, {})
    expect({ version: data.facts.version, releases: data.releases }).toEqual({ version: '1.0.0', releases: [] })
  })

  test('lists the code the privacy fact scans and the guide the compatibility marks come from', () => {
    expect([...SITE_INPUTS]).toEqual([
      '.claude-plugin/plugin.json',
      'README.md',
      'CHANGELOG.md',
      'docs/design/brand',
      'docs/guide/compatibility.md',
      'hooks',
      'statusline'
    ])
  })
})

describe('readSiteData, brand files', () => {
  // No web manifest: it would ship unlinked, naming icons the site does not serve (plan ruling 19, amended).
  test('BRAND_FILES lists the state mascots and social cards, and no webmanifest', () => {
    expect([...BRAND_FILES]).toEqual([
      'icons/favicon-32.png',
      'icons/apple-touch-icon.png',
      'ghostframe-mascot.svg',
      'ghostframe-mascot-green.svg',
      'ghostframe-mascot-amber.svg',
      'ghostframe-mascot-red.svg',
      'ghostframe-lockup-dark.svg',
      'ghostframe-wordmark-white.svg',
      'social/og-image.png',
      'social/twitter-card.png'
    ])
  })

  test('holds the bytes of every listed brand file, as exported', () => {
    const { brand } = readSiteData(fixture)
    expect([...brand.keys()]).toEqual([...BRAND_FILES])
    expect(brand.get('icons/favicon-32.png')?.equals(readFileSync(join(fixture, 'docs/design/brand/icons/favicon-32.png')))).toBe(true)
  })

  test('fails, naming the file, when a listed brand file is missing', () => {
    const repo = mkdtempSync(join(tmpdir(), 'site-data-'))
    cpSync(fixture, repo, { recursive: true })
    rmSync(join(repo, 'docs/design/brand/icons/apple-touch-icon.png'))
    expect(() => readSiteData(repo)).toThrow('brand file docs/design/brand/icons/apple-touch-icon.png is missing')
  })
})

describe('readGlyphInputs', () => {
  test("lists the site's own content files, whose strings the font subsets cover", () => {
    expect([...GLYPH_INPUTS]).toEqual(['site/src/content/words.ts', 'site/src/content/session.ts', 'site/src/content/faq.ts'])
  })

  test('reads each glyph input, in GLYPH_INPUTS order', () => {
    expect(readGlyphInputs(fixture)).toEqual([
      "export const boot = 'ghostframe --attach'\n",
      "export const line = '✓ done'\n",
      "export const faq = [{ q: 'Why?', a: '◆ because' }]\n"
    ])
  })

  test('fails, naming the file, when one is missing', () => {
    const repo = mkdtempSync(join(tmpdir(), 'site-data-'))
    cpSync(fixture, repo, { recursive: true })
    rmSync(join(repo, GLYPH_INPUTS[1]))
    expect(() => readGlyphInputs(repo)).toThrow(`glyph input ${GLYPH_INPUTS[1]} is missing`)
  })
})

describe('readBunPin', () => {
  test("is the Bun version the repository's mise.toml pins", () => {
    expect(readBunPin(fixture)).toBe('1.2.3')
  })

  test('fails when mise.toml pins no Bun', () => {
    const repo = mkdtempSync(join(tmpdir(), 'site-data-'))
    cpSync(fixture, repo, { recursive: true })
    writeFileSync(join(repo, 'mise.toml'), '[tools]\n')
    expect(() => readBunPin(repo)).toThrow()
  })
})

describe('lastChanged', () => {
  // A git hook (pre-push) exports GIT_DIR, GIT_INDEX_FILE and the like; left set, they turn these throwaway
  // repositories' git calls, and lastChanged's own, onto the repository the hook runs in.
  for (const name of Object.keys(process.env)) if (name.startsWith('GIT_')) delete process.env[name]
  const identity = ['-c', 'commit.gpgsign=false', '-c', 'user.name=t', '-c', 'user.email=t@example.com']
  const git = (cwd: string, ...args: string[]) => execFileSync('git', [...identity, ...args], { cwd, encoding: 'utf8' })
  const commit = (repo: string, file: string, date: string) => {
    writeFileSync(join(repo, file), date)
    git(repo, 'add', file)
    execFileSync('git', [...identity, 'commit', '-q', '-m', file], { cwd: repo, env: { ...process.env, GIT_COMMITTER_DATE: date, GIT_AUTHOR_DATE: date } })
  }
  const repoWithHistory = () => {
    const repo = mkdtempSync(join(tmpdir(), 'last-changed-'))
    git(repo, 'init', '-q')
    commit(repo, 'a.txt', '2026-01-01T10:00:00Z')
    commit(repo, 'b.txt', '2026-02-02T11:30:00+00:00')
    return repo
  }

  test('is the committer date of the last commit touching the paths, not the latest commit', () => {
    const repo = repoWithHistory()
    expect(lastChanged(repo, ['a.txt'])).toBe('2026-01-01T10:00:00Z')
    expect(lastChanged(repo, ['a.txt', 'b.txt'])).toBe('2026-02-02T11:30:00Z')
  })

  test('fails, naming the path, when any listed path is not in the repository', () => {
    expect(() => lastChanged(repoWithHistory(), ['a.txt', 'missing.txt'])).toThrow('missing.txt is not in the repository')
  })

  test('fails, naming the paths, when no commit touches them', () => {
    const repo = repoWithHistory()
    writeFileSync(join(repo, 'untracked.txt'), 'x')
    expect(() => lastChanged(repo, ['untracked.txt'])).toThrow('no commit touches untracked.txt')
  })

  test('fails loudly in a shallow clone', () => {
    const clone = join(mkdtempSync(join(tmpdir(), 'last-changed-')), 'clone')
    execFileSync('git', ['clone', '-q', '--depth', '1', `file://${repoWithHistory().replaceAll('\\', '/')}`, clone])
    expect(() => lastChanged(clone, ['a.txt'])).toThrow('shallow')
  })
})

// A folder input stands for any file in it.
const changed = (input: string): string => (statSync(join(import.meta.dir, '..', '..', '..', input)).isDirectory() ? `${input}/a-file.ts` : input)

describe("the website's CI jobs", () => {
  const website = JOBS.filter(j => j.runs === 'site')

  test('are the build, the browser tests and Lighthouse, all on the site decision', () => {
    expect(website.map(j => j.name)).toEqual(['Website build', 'Website browser tests', 'Website Lighthouse'])
  })

  test.each([...SITE_INPUTS])('all run when %s changes', input => {
    const plan = planOf([changed(input)])
    expect(website.map(j => runsIn(j, plan))).toEqual([true, true, true])
  })
})
