import type { APIRoute } from 'astro'
import { sitemapPages, sitemapXml } from '#build/seo/sitemap'
import { siteRepo } from '#build/site-data/site-data'
import { origin } from '../site'

export const GET: APIRoute = () => new Response(sitemapXml(sitemapPages(siteRepo()), origin), { headers: { 'content-type': 'application/xml' } })
