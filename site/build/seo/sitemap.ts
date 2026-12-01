// The sitemap (sitemaps.org): each page's URL on the origin and when its inputs last changed.
import { SITE_INPUTS, lastChanged, readsNoChangelog } from '#build/site-data/site-data'

// Only the release notes read these; typed as site inputs, so a renamed input fails the type check here.
const RELEASE_INPUTS: (typeof SITE_INPUTS)[number][] = ['CHANGELOG.md', 'release-please-config.json', 'docs/development/releases']

/**
 * The files each page is built from; its lastmod is the last commit touching any of them (never the build time). The
 * landing page shows the facts and the brand art, so every site input but the release inputs counts, and any change in
 * site/src (layout, styles, words) reshapes it. The release notes come from the changelog and the release docs, parsed
 * by build/release-notes, with their ranges from release-please's config, in the same layout and styles. Before 1.0.0
 * CHANGELOG.md is untracked (CI writes it from the release branch), so its edits do not move lastmod until it is tracked.
 */
export const SITEMAP_PAGES = [
  { path: '/', inputs: ['site/src', ...SITE_INPUTS.filter(input => !RELEASE_INPUTS.includes(input))] },
  { path: '/releases/', inputs: ['site/src', ...RELEASE_INPUTS, 'site/build/release-notes'] }
]

/**
 * Each page of SITEMAP_PAGES with its lastmod in the repository at `repo`. With no changelog outside CI (as
 * readSiteData reads it) the release notes are dated by their other inputs; in CI a missing one still throws.
 */
export function sitemapPages(repo: string, env: Record<string, string | undefined> = process.env): { path: string; lastmod: string }[] {
  const skip = readsNoChangelog(repo, env)
  return SITEMAP_PAGES.map(({ path, inputs }) => ({
    path,
    lastmod: lastChanged(
      repo,
      inputs.filter(p => !(skip && p === 'CHANGELOG.md'))
    )
  }))
}
export function sitemapXml(pages: { path: string; lastmod: string }[], origin: string): string {
  const urls = pages.map(({ path, lastmod }) => `<url><loc>${origin}${path}</loc><lastmod>${lastmod}</lastmod></url>`)
  return ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', ...urls, '</urlset>', ''].join('\n')
}
