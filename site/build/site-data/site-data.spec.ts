import { describe, expect, test } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { JOBS, planOf, runsIn } from '../../../tools/ci/map'
import {
  BRAND_FILES,
  GLYPH_INPUTS,
  SITE_INPUTS,
  historyStart,
  isTagged,
  lastChanged,
  readBunPin,
  readGlyphInputs,
  readSiteData,
  releaseHistory
} from './site-data'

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
    const { repo } = fixtureRepo()
    rmSync(join(repo, 'CHANGELOG.md'))
    const data = readSiteData(repo, {})
    expect({ version: data.facts.version, releases: data.releases }).toEqual({ version: '1.0.0', releases: [] })
  })

  test('lists the code the privacy fact scans, the guide the compatibility marks come from and the release inputs', () => {
    expect([...SITE_INPUTS]).toEqual([
      '.claude-plugin/plugin.json',
      'README.md',
      'CHANGELOG.md',
      'release-please-config.json',
      'docs/development/releases',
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

// A git hook (pre-push) exports GIT_DIR, GIT_INDEX_FILE and the like; left set, they turn the throwaway repositories'
// git calls, and site data's own, onto the repository the hook runs in.
for (const name of Object.keys(process.env)) if (name.startsWith('GIT_')) delete process.env[name]
const identity = ['-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', '-c', 'user.name=t', '-c', 'user.email=t@example.com']
const git = (cwd: string, ...args: string[]) => execFileSync('git', [...identity, ...args], { cwd, encoding: 'utf8' }).trim()
/** Runs a git command that commits, with both its dates at `date`. */
const gitAt = (cwd: string, date: string, ...args: string[]) =>
  execFileSync('git', [...identity, ...args], { cwd, encoding: 'utf8', env: { ...process.env, GIT_COMMITTER_DATE: date, GIT_AUTHOR_DATE: date } })
/** An empty commit on `date`; returns its hash. */
const commitOn = (repo: string, date: string): string => {
  gitAt(repo, `${date}T12:00:00Z`, 'commit', '-q', '--allow-empty', '-m', date)
  return git(repo, 'rev-parse', 'HEAD')
}
/** A copy of the fixture repository as a git repository: its files in a root commit on 2026-11-01, which
 * release-please-config.json names as the bootstrap commit. Returns the folder and the root commit. */
const fixtureRepo = (): { repo: string; root: string } => {
  const repo = mkdtempSync(join(tmpdir(), 'site-data-'))
  cpSync(fixture, repo, { recursive: true })
  git(repo, 'init', '-q')
  git(repo, 'add', '-A')
  gitAt(repo, '2026-11-01T12:00:00Z', 'commit', '-q', '-m', 'root')
  const root = git(repo, 'rev-parse', 'HEAD')
  const config = join(repo, 'release-please-config.json')
  writeFileSync(config, readFileSync(config, 'utf8').replace(/"bootstrap-sha": "[0-9a-f]+"/, `"bootstrap-sha": "${root}"`))
  return { repo, root }
}

const commit = (repo: string, file: string, date: string) => {
  writeFileSync(join(repo, file), date)
  git(repo, 'add', file)
  gitAt(repo, date, 'commit', '-q', '-m', file)
}
const repoWithHistory = () => {
  const repo = mkdtempSync(join(tmpdir(), 'last-changed-'))
  git(repo, 'init', '-q')
  commit(repo, 'a.txt', '2026-01-01T10:00:00Z')
  commit(repo, 'b.txt', '2026-02-02T11:30:00+00:00')
  return repo
}

describe('lastChanged', () => {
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

// main: root 11-01, two on 11-02, 11-05, then a merge on 11-05 of a side commit on 11-03, then 11-12, tagged v1.0.0.
const history = () => {
  const repo = mkdtempSync(join(tmpdir(), 'release-history-'))
  git(repo, 'init', '-q', '-b', 'main')
  const root = commitOn(repo, '2026-11-01')
  commitOn(repo, '2026-11-02')
  commitOn(repo, '2026-11-02')
  git(repo, 'branch', 'side')
  commitOn(repo, '2026-11-05')
  git(repo, 'switch', '-q', 'side')
  commitOn(repo, '2026-11-03')
  git(repo, 'switch', '-q', 'main')
  gitAt(repo, '2026-11-05T13:00:00Z', 'merge', '-q', '--no-ff', '-m', 'merge side', 'side')
  commitOn(repo, '2026-11-12')
  git(repo, 'tag', 'v1.0.0')
  return { repo, root }
}

describe('release history from git', () => {
  test('releaseHistory counts first-parent commits and zero-fills every day of the range', () => {
    const { repo, root } = history()
    const { from, to, commits, perDay } = releaseHistory(repo, root.slice(0, 7), 'v1.0.0')
    expect({ from, to, commits }).toEqual({ from: root.slice(0, 7), to: 'v1.0.0', commits: 5 })
    expect(perDay.map(d => [d.date, d.count])).toEqual([
      ['2026-11-02', 2],
      ['2026-11-03', 0],
      ['2026-11-04', 0],
      ['2026-11-05', 2],
      ['2026-11-06', 0],
      ['2026-11-07', 0],
      ['2026-11-08', 0],
      ['2026-11-09', 0],
      ['2026-11-10', 0],
      ['2026-11-11', 0],
      ['2026-11-12', 1]
    ])
  })

  test("marks the 7 days ending on the range's last day as the release week", () => {
    const { repo, root } = history()
    const week = releaseHistory(repo, root, 'HEAD')
      .perDay.filter(d => d.release)
      .map(d => d.date)
    expect(week).toEqual(['2026-11-06', '2026-11-07', '2026-11-08', '2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12'])
  })

  test('takes the range from the earliest to the latest date, even when a committer date runs backwards', () => {
    const repo = mkdtempSync(join(tmpdir(), 'release-history-'))
    git(repo, 'init', '-q')
    const root = commitOn(repo, '2026-11-01')
    commitOn(repo, '2026-11-10')
    commitOn(repo, '2026-11-05')
    const { commits, perDay } = releaseHistory(repo, root, 'HEAD')
    expect(perDay.map(d => [d.date, d.count])).toEqual([
      ['2026-11-05', 1],
      ['2026-11-06', 0],
      ['2026-11-07', 0],
      ['2026-11-08', 0],
      ['2026-11-09', 0],
      ['2026-11-10', 1]
    ])
    expect(perDay.reduce((n, d) => n + d.count, 0)).toBe(commits)
  })

  test('fails on a range with no commit', () => {
    expect(() => releaseHistory(history().repo, 'v1.0.0', 'HEAD')).toThrow('no commit between v1.0.0 and HEAD')
  })

  test('isTagged reads the v<version> tag', () => {
    const { repo } = history()
    expect([isTagged(repo, '1.0.0'), isTagged(repo, '1.1.0')]).toEqual([true, false])
  })

  test('historyStart is the root commit, its date and short hash', () => {
    const { repo, root } = history()
    expect(historyStart(repo)).toEqual({ date: '2026-11-01', commit: root.slice(0, 7) })
  })

  test('each git read fails loudly in a shallow clone', () => {
    const clone = join(mkdtempSync(join(tmpdir(), 'release-history-')), 'clone')
    execFileSync('git', ['clone', '-q', '--depth', '1', `file://${history().repo.replaceAll('\\', '/')}`, clone])
    const shallow = 'the repository is a shallow clone: fetch its full history (fetch-depth: 0)'
    expect(() => releaseHistory(clone, 'HEAD~1', 'HEAD')).toThrow(shallow)
    expect(() => isTagged(clone, '1.0.0')).toThrow(shallow)
    expect(() => historyStart(clone)).toThrow(shallow)
  })
})

describe('readSiteData, release entries', () => {
  const twoReleases = readFileSync(join(import.meta.dir, '..', 'release-notes', 'fixtures', 'two-releases.md'), 'utf8')

  test('an untagged newest release reads as untagged, its history running from the bootstrap commit to HEAD', () => {
    const { repo, root } = fixtureRepo()
    commitOn(repo, '2026-11-20')
    const [release] = readSiteData(repo).releases
    expect(release?.state).toEqual({ kind: 'untagged' })
    expect({ from: release?.history.from, to: release?.history.to, commits: release?.history.commits }).toEqual({
      from: root.slice(0, 7),
      to: 'HEAD',
      commits: 1
    })
  })

  test('a tagged newest release reads as latest, with the changelog date', () => {
    const { repo } = fixtureRepo()
    commitOn(repo, '2026-11-20')
    git(repo, 'tag', 'v1.0.0')
    const [release] = readSiteData(repo).releases
    expect({ state: release?.state, to: release?.history.to }).toEqual({ state: { kind: 'latest', date: '2026-11-28' }, to: 'v1.0.0' })
  })

  test('an older tagged release reads as its date; each release counts its own range', () => {
    const { repo, root } = fixtureRepo()
    commitOn(repo, '2026-11-20')
    git(repo, 'tag', 'v1.0.0')
    commitOn(repo, '2026-12-01')
    commitOn(repo, '2026-12-02')
    git(repo, 'tag', 'v1.1.0')
    writeFileSync(join(repo, 'CHANGELOG.md'), twoReleases)
    const releases = readSiteData(repo).releases
    expect(releases.map(r => [r.version, r.state, r.history.from, r.history.to, r.history.commits])).toEqual([
      ['1.1.0', { kind: 'latest', date: '2026-12-05' }, 'v1.0.0', 'v1.1.0', 2],
      ['1.0.0', { kind: 'dated', date: '2026-11-28' }, root.slice(0, 7), 'v1.0.0', 1]
    ])
  })

  test('reads each release doc there is, and a release with none has no doc', () => {
    const { repo } = fixtureRepo()
    commitOn(repo, '2026-11-20')
    git(repo, 'tag', 'v1.0.0')
    commitOn(repo, '2026-12-01')
    writeFileSync(join(repo, 'CHANGELOG.md'), twoReleases)
    const releases = readSiteData(repo).releases
    expect(releases.map(r => r.doc?.highlights.length ?? null)).toEqual([null, 4])
  })

  // release-please's branch carries the next pending version above the last one tagged (ruling 2).
  test('an untagged pending release above a tagged one: the pending one is untagged, the tagged one latest', () => {
    const { repo } = fixtureRepo()
    commitOn(repo, '2026-11-20')
    git(repo, 'tag', 'v1.0.0')
    commitOn(repo, '2026-12-01')
    writeFileSync(join(repo, 'CHANGELOG.md'), twoReleases)
    expect(readSiteData(repo).releases.map(r => r.state)).toEqual([{ kind: 'untagged' }, { kind: 'latest', date: '2026-11-28' }])
  })

  test('gives the start of history: the root commit', () => {
    const { repo, root } = fixtureRepo()
    commitOn(repo, '2026-11-20')
    expect(readSiteData(repo).start).toEqual({ date: '2026-11-01', commit: root.slice(0, 7) })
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
