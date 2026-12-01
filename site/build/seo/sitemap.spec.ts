import { describe, expect, test } from 'bun:test'
import { SITE_INPUTS } from '#build/site-data/site-data'
import { SITEMAP_PAGES, sitemapXml } from './sitemap'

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
