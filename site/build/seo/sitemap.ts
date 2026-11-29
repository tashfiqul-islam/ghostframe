// The sitemap (sitemaps.org): each page's URL on the origin and when its inputs last changed.
export function sitemapXml(pages: { path: string; lastmod: string }[], origin: string): string {
  const urls = pages.map(({ path, lastmod }) => `<url><loc>${origin}${path}</loc><lastmod>${lastmod}</lastmod></url>`)
  return ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', ...urls, '</urlset>', ''].join('\n')
}
