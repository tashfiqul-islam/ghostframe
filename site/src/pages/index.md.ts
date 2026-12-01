import type { APIRoute } from 'astro'
import { siteData } from '#build/site-data/site-data'
import { landingMarkdown } from '../content/twin'

// The landing page's Markdown copy; dist/_headers names its content type (build/headers).
export const GET: APIRoute = () => new Response(landingMarkdown(siteData().facts), { headers: { 'content-type': 'text/markdown; charset=utf-8' } })
