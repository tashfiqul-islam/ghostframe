import { expect, test } from '@playwright/test'
import { words } from '../src/content/words'
import { origin } from '../src/site'

test('the landing page names the product and its tagline', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveTitle(words.landing.title)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('ghostframe')
})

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
