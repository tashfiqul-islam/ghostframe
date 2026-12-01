import type { APIRoute } from 'astro'
import { siteData } from '#build/site-data/site-data'
import { releasesMarkdown } from '../../content/releases-twin'

// The release notes' Markdown copy; dist/_headers names its content type (build/headers).
export const GET: APIRoute = () => {
  const { releases, facts, start } = siteData()
  return new Response(releasesMarkdown(releases, facts, start), { headers: { 'content-type': 'text/markdown; charset=utf-8' } })
}
