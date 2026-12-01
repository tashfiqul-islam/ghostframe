import type { APIRoute } from 'astro'
import { atomFeed } from '#build/release-notes/releases'
import { siteData } from '#build/site-data/site-data'
import { origin } from '../../site'

export const GET: APIRoute = () => {
  const { releases, start } = siteData()
  return new Response(atomFeed(releases, origin, start.date), { headers: { 'content-type': 'application/atom+xml; charset=utf-8' } })
}
