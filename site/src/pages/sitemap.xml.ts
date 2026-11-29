import type { APIRoute } from 'astro'
import { sitemapXml } from '../../build/seo/sitemap'
import { lastChanged, siteRepo } from '../../build/site-data/site-data'
import { origin } from '../site'

// The files each page is built from; its lastmod is the last commit touching any of them (never the build time).
// The landing page shows the facts, so their files count, and any change in site/src (layout, styles, words) reshapes it.
const FACTS = ['.claude-plugin/plugin.json', 'README.md', 'statusline/render.ts']
const PAGES = [
  { path: '/', inputs: ['site/src', ...FACTS] },
  // The release notes come from the changelog, parsed and rendered by these folders.
  { path: '/releases/', inputs: ['CHANGELOG.md', 'site/src/release-notes', 'site/src/pages/releases', 'site/build/release-notes'] }
]

export const GET: APIRoute = () => {
  const repo = siteRepo()
  const pages = PAGES.map(({ path, inputs }) => ({ path, lastmod: lastChanged(repo, inputs) }))
  return new Response(sitemapXml(pages, origin), { headers: { 'content-type': 'application/xml' } })
}
