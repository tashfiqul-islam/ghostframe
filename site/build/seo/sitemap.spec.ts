import { afterAll, describe, expect, test } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { SITE_INPUTS } from '#build/site-data/site-data'
import { SITEMAP_PAGES, sitemapPages, sitemapXml } from './sitemap'
import { removeTemp, tempDir } from '../../tests/temp-dir'

afterAll(removeTemp)

/** A git repository holding every page's inputs but CHANGELOG.md, in one commit on 2026-11-20. */
function repoWithoutChangelog(): string {
  const repo = tempDir('sitemap-')
  for (const input of new Set(SITEMAP_PAGES.flatMap(p => p.inputs))) {
    if (input === 'CHANGELOG.md') continue
    mkdirSync(dirname(join(repo, input)), { recursive: true })
    writeFileSync(join(repo, input), input)
  }
  const git = (...args: string[]) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], {
      cwd: repo,
      env: { ...process.env, GIT_COMMITTER_DATE: '2026-11-20T09:00:00+06:00', GIT_AUTHOR_DATE: '2026-11-20T09:00:00+06:00' }
    })
  git('init', '-q')
  git('add', '.')
  git('commit', '-q', '-m', 'inputs')
  return repo
}

// Review Focus 1: main has no CHANGELOG.md outside CI, and the build must still date the release notes.
describe('sitemapPages with no changelog', () => {
  const repo = repoWithoutChangelog()

  test('outside CI, dates the release notes by their other inputs', () => {
    expect(sitemapPages(repo, {}).map(p => [p.path, p.lastmod])).toEqual([
      ['/', '2026-11-20T09:00:00+06:00'],
      ['/releases/', '2026-11-20T09:00:00+06:00']
    ])
  })

  test('in CI, still requires it', () => {
    expect(() => sitemapPages(repo, { CI: 'true' })).toThrow('CHANGELOG.md is not in the repository')
  })
})

describe('sitemapXml', () => {
  test('lists each page on the origin with its lastmod', () => {
    const pages = [
      { path: '/', lastmod: '2026-11-29T16:54:06+06:00' },
      { path: '/releases/', lastmod: '2026-11-20T09:00:00+00:00' }
    ]
    expect(sitemapXml(pages, 'https://example.com')).toBe(
      [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        '<url><loc>https://example.com/</loc><lastmod>2026-11-29T16:54:06+06:00</lastmod></url>',
        '<url><loc>https://example.com/releases/</loc><lastmod>2026-11-20T09:00:00+00:00</lastmod></url>',
        '</urlset>',
        ''
      ].join('\n')
    )
  })
})

describe('SITEMAP_PAGES', () => {
  test('lists the landing page and the release notes, not the 404', () => {
    expect(SITEMAP_PAGES.map(p => p.path)).toEqual(['/', '/releases/'])
  })

  test('dates the landing page by site/src and every site input but the release inputs, which only the release notes show', () => {
    const [landing, releases] = SITEMAP_PAGES
    const release = ['CHANGELOG.md', 'release-please-config.json', 'docs/development/releases']
    expect(landing?.inputs).toEqual(['site/src', ...SITE_INPUTS.filter(input => !release.includes(input))])
    expect(releases?.inputs).toEqual(['site/src', ...release, 'site/build/release-notes'])
  })
})
