import { expect, test } from '@playwright/test'
import { siteData } from '#build/site-data/site-data'
import { words } from '../src/content/words'
import { origin } from '../src/site'

declare global {
  interface Window {
    lcp: { tag: string | null; size: number; time: number }[]
  }
}

test('the landing page names the product and its tagline', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveTitle(words.landing.title)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(words.hero.heading.join(' '))
})

test('the hero shows the status line command, ruling 1', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('#top [data-command]')).toHaveText(siteData().facts.statusLineCommand)
})

// ADR 0018: the headline is the largest contentful paint. The eye slip's red copy fades in about 11.4 s after load, so
// for 13 s no later paint may take its place (Chrome records an element that turns visible late as a new candidate).
for (const [width, height] of [
  [1440, 900],
  [390, 844]
] as const) {
  test(`at ${width} the headline stays the largest contentful paint for 13 s`, async ({ page }) => {
    test.setTimeout(30_000)
    await page.setViewportSize({ width, height })
    await page.addInitScript(() => {
      window.lcp = []
      new PerformanceObserver(list => {
        for (const entry of list.getEntries() as (PerformanceEntry & { element: Element | null; size: number })[])
          window.lcp.push({ tag: entry.element?.tagName ?? null, size: entry.size, time: Math.round(entry.startTime) })
      }).observe({ type: 'largest-contentful-paint', buffered: true })
    })
    await page.goto('/')
    await page.waitForTimeout(13_000)
    const entries = await page.evaluate(() => window.lcp)
    expect(entries.at(-1)?.tag, JSON.stringify(entries)).toBe('H1')
  })
}

test('a missing page answers with a real 404 status', async ({ page }) => {
  const response = await page.goto('/no-such-page/')
  expect(response?.status()).toBe(404)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(words.notFound.heading)
})

test('the test server refuses a path that climbs out of dist/, answering with the 404 page', async ({ request }) => {
  // The slash encoded, so the URL parser keeps ..%2f as one segment and the server's decoding makes it a climb.
  const response = await request.get('/..%2fpackage.json')
  expect(response.status()).toBe(404)
  expect(await response.text()).not.toContain('"name": "ghostframe-site"')
})

test('llms.txt is served as UTF-8 text, opens with the H1 and links the landing page on the site origin', async ({ request }) => {
  const response = await request.get('/llms.txt')
  expect(response.status()).toBe(200)
  expect(response.headers()['content-type']).toBe('text/plain; charset=utf-8')
  const text = await response.text()
  expect(text.startsWith(`# ghostframe\n\n> ${words.landing.description}\n`)).toBe(true)
  expect(text).toContain(`](${origin}/)`)
})

test('robots.txt is UTF-8 text that welcomes every crawler and names the sitemap on the origin', async ({ request }) => {
  const response = await request.get('/robots.txt')
  expect(response.status()).toBe(200)
  expect(response.headers()['content-type']).toBe('text/plain; charset=utf-8')
  expect(await response.text()).toBe(`User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`)
})

test('sitemap.xml is XML that lists the landing page and the release notes, not the 404', async ({ request }) => {
  const response = await request.get('/sitemap.xml')
  expect(response.status()).toBe(200)
  expect(response.headers()['content-type']).toBe('application/xml')
  const xml = await response.text()
  expect(xml).toContain(`<loc>${origin}/</loc><lastmod>`)
  expect(xml).toContain(`<loc>${origin}/releases/</loc><lastmod>`)
  expect([...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1])).toEqual([`${origin}/`, `${origin}/releases/`])
})

test('every page names its canonical URL on the site origin', async ({ page }) => {
  await page.goto('/releases/')
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `${origin}/releases/`)
})
