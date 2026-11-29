// The sitemap (sitemaps.org): each page's URL on the origin and when its inputs last changed.
import { SITE_INPUTS, lastChanged } from '#build/site-data/site-data'

// Only the release notes read the changelog; typed as a site input, so a renamed input fails the type check here.
const CHANGELOG: (typeof SITE_INPUTS)[number] = 'CHANGELOG.md'

/**
 * The files each page is built from; its lastmod is the last commit touching any of them (never the build time). The
 * landing page shows the facts and the brand art, so every site input but the changelog counts, and any change in
 * site/src (layout, styles, words) reshapes it. The release notes come from the changelog, parsed by
 * build/release-notes, in the same layout and styles. Before 1.0.0 CHANGELOG.md is untracked (CI writes it from the
 * release branch), so its edits do not move lastmod until it is tracked.
 */
export const SITEMAP_PAGES = [
  { path: '/', inputs: ['site/src', ...SITE_INPUTS.filter(input => input !== CHANGELOG)] },
  { path: '/releases/', inputs: ['site/src', CHANGELOG, 'site/build/release-notes'] }
]

/** Each page of SITEMAP_PAGES with its lastmod in the repository at `repo`. */
export function sitemapPages(repo: string): { path: string; lastmod: string }[] {
  return SITEMAP_PAGES.map(({ path, inputs }) => ({ path, lastmod: lastChanged(repo, inputs) }))
}
export function sitemapXml(pages: { path: string; lastmod: string }[], origin: string): string {
  const urls = pages.map(({ path, lastmod }) => `<url><loc>${origin}${path}</loc><lastmod>${lastmod}</lastmod></url>`)
  return ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', ...urls, '</urlset>', ''].join('\n')
}
