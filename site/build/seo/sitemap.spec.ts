import { describe, expect, test } from 'bun:test'
import { sitemapXml } from './sitemap'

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
