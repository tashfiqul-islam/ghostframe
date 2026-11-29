import type { APIRoute } from 'astro'
import { sitemapXml } from '../../build/seo/sitemap'
import { lastChanged, siteRepo } from '../../build/site-data/site-data'
import { origin } from '../site'

// The files each page is built from; its lastmod is the last commit touching any of them (never the build time).
// The landing page shows the facts, so their files count, and any change in site/src (layout, styles, words) reshapes it.
const FACTS = ['.claude-plugin/plugin.json', 'README.md', 'statusline/render.ts']
const PAGES = [
  { path: '/', inputs: ['site/src', ...FACTS] },
  // The release notes come from the changelog, parsed by build/release-notes, in the same layout and styles as the rest.
  // Before 1.0.0 CHANGELOG.md is untracked (CI writes it from the release branch), so its edits do not move lastmod
  // until it is tracked.
  { path: '/releases/', inputs: ['site/src', 'CHANGELOG.md', 'site/build/release-notes'] }
]

export const GET: APIRoute = () => {
  const repo = siteRepo()
  const pages = PAGES.map(({ path, inputs }) => ({ path, lastmod: lastChanged(repo, inputs) }))
  return new Response(sitemapXml(pages, origin), { headers: { 'content-type': 'application/xml' } })
}
