import type { APIRoute } from 'astro'
import { origin } from '../site'

// ADR 0026: the site welcomes every crawler, AI ones included.
export const GET: APIRoute = () =>
  new Response(`User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`, { headers: { 'content-type': 'text/plain; charset=utf-8' } })
