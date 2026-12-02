// Where the site lives: the one fact about it the repository cannot supply. Canonical URLs, the sitemap, the feed and
// the social tags all read `origin`. The owner sets it as the repository variable SITE_ORIGIN, which CI passes to every
// website job; a build without it (local, pull requests) uses the stand-in below, which the deploy refuses.
// Read at build time only (Astro frontmatter, build scripts, specs): no browser script imports this module.

// shortcut: the workers.dev address stands in until the owner sets SITE_ORIGIN; the deploy refuses it until then.
const STAND_IN = 'https://ghostframe.example.workers.dev'

export function siteOrigin(value: string): string {
  if (value === '') throw new Error('the site origin is empty: set the repository variable SITE_ORIGIN')
  const url = new URL(value)
  if (url.protocol !== 'https:') throw new Error(`the site origin must be https://, not ${JSON.stringify(value)}`)
  if (url.pathname !== '/' || url.search || url.hash) throw new Error(`the site origin is scheme and host only, not ${JSON.stringify(value)}`)
  return url.origin
}

/** SITE_ORIGIN when set and not empty (GitHub passes an unset variable as ''), otherwise the stand-in. */
export const originFrom = (env: Record<string, string | undefined>): string => siteOrigin(env['SITE_ORIGIN'] || STAND_IN)

/** True for the stand-in and for hosts no one deploys to: localhost and the RFC 2606 test names. */
export function isPlaceholderOrigin(value: string): boolean {
  const host = new URL(value).hostname
  return host === new URL(STAND_IN).hostname || host === 'localhost' || /\.(example|invalid|test)$/.test(host)
}

export const origin = originFrom(process.env)
