import { expect, test, type Page } from '@playwright/test'

import { siteData } from '#build/site-data/site-data'
import { words } from '../content/words'

const { version, licence, repository } = siteData().facts

const footer = (page: Page) => page.getByRole('contentinfo')
const wordmark = (page: Page) => footer(page).locator('[data-wordmark]')
const light = (page: Page, name: 'wordmark' | 'soft') => footer(page).locator(`[data-light="${name}"]`)

interface Point {
  x: number
  y: number
}

/** The centre of an element's box as drawn, transform included, in viewport pixels. */
const centre = (page: Page, name: 'wordmark' | 'soft'): Promise<Point> =>
  light(page, name).evaluate(el => {
    const box = el.getBoundingClientRect()
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
  })

const near = (a: Point, b: Point) => Math.abs(a.x - b.x) <= 1 && Math.abs(a.y - b.y) <= 1

/**
 * Where the Footer artboard parks the two lights: the wordmark light 700 px across and 110 px down the wordmark, the
 * soft light 780 px across the 1440 frame (60 px right of its centre) and 502 px down the footer's body.
 */
async function parked(page: Page): Promise<{ wordmark: Point; soft: Point }> {
  const mark = await wordmark(page).boundingBox()
  const body = await footer(page).locator('[data-footer-body]').boundingBox()
  if (!mark || !body) throw new Error('the footer has no wordmark or body box')
  return { wordmark: { x: mark.x + 700, y: mark.y + 110 }, soft: { x: body.x + body.width / 2 + 60, y: body.y + 502 } }
}

/** Lengthens the landing page before its scripts run, so the footer starts far below the window. */
async function farFooter(page: Page, path: string): Promise<void> {
  await page.route(
    url => url.pathname === path,
    async route => {
      const response = await route.fetch()
      const body = (await response.text()).replace(/<main id="main"[^>]*>/, `$&${'<br>'.repeat(300)}`)
      await route.fulfill({ response, body })
    }
  )
}

test.describe('the footer light', () => {
  for (const width of [1440, 1280]) {
    test(`at ${width} follows the pointer: each light's centre comes to rest under it`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/')
      await wordmark(page).scrollIntoViewIfNeeded()
      const mark = await wordmark(page).boundingBox()
      if (!mark) throw new Error('no wordmark box')
      const at = { x: Math.round(mark.x + mark.width * 0.3), y: Math.round(mark.y + mark.height * 0.6) }
      await page.mouse.move(at.x, at.y)
      await expect.poll(async () => near(await centre(page, 'wordmark'), at)).toBe(true)
      await expect.poll(async () => near(await centre(page, 'soft'), at)).toBe(true)
      await expect(light(page, 'wordmark')).toHaveCSS('transition', 'transform 0.32s cubic-bezier(0.2, 0.8, 0.2, 1)')
    })
  }

  test('at 1440 rests at the artboard position before the pointer moves', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/')
    await wordmark(page).scrollIntoViewIfNeeded()
    const rest = await parked(page)
    expect(near(await centre(page, 'wordmark'), rest.wordmark)).toBe(true)
    expect(near(await centre(page, 'soft'), rest.soft)).toBe(true)
  })

  test('under reduced motion stays parked when the pointer moves', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    await wordmark(page).scrollIntoViewIfNeeded()
    const mark = await wordmark(page).boundingBox()
    if (!mark) throw new Error('no wordmark box')
    await page.mouse.move(mark.x + 100, mark.y + 50)
    await expect(light(page, 'wordmark')).toHaveCSS('transition', 'none')
    const rest = await parked(page)
    expect(near(await centre(page, 'wordmark'), rest.wordmark)).toBe(true)
    expect(near(await centre(page, 'soft'), rest.soft)).toBe(true)
  })
})

test.describe('the footer at 390 without JavaScript', () => {
  test.use({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false })

  test('rests as the artboard draws it, and the menu link shows all four sections in the link list', async ({ page }) => {
    await page.goto('/')
    const list = page.locator('#site-menu')
    await expect(list.getByRole('link', { name: words.nav.links[0]!.label, exact: true })).toBeHidden()
    await page.getByRole('navigation', { name: words.nav.label, exact: true }).locator('[data-menu-button]').click()
    await expect(page).toHaveURL(/#site-menu$/)
    await Promise.all(words.nav.links.map(link => expect(list.locator(`a[href="${link.href}"]`)).toBeVisible()))
  })
})

test.describe('the footer at 390', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('sets the switch in 10.5 px type (182 x 44) and the caption 421 px down a 495 px footer, as Page-390-b does', async ({ page }) => {
    await page.goto('/')
    const button = footer(page).locator('[data-motion-switch]')
    await expect(button).toHaveCSS('font-size', '10.5px')
    await expect(button).toHaveCSS('letter-spacing', '1.365px')
    const [box, foot, caption] = await Promise.all([button.boundingBox(), footer(page).boundingBox(), footer(page).locator('[data-caption]').boundingBox()])
    if (!box || !foot || !caption) throw new Error('the footer, its switch or its caption has no box')
    expect({ width: Math.round(box.width), height: box.height }).toEqual({ width: 182, height: 44 })
    expect({ footer: foot.height, caption: caption.y - foot.y, captionHeight: caption.height }).toEqual({ footer: 495, caption: 421, captionHeight: 34 })
  })
})

test.describe('the footer at 1024', () => {
  test.use({ viewport: { width: 1024, height: 900 } })

  // Owner, 2026-11-30: the small hero copy's glyph field must not touch the wordmark; --space-5 stays between them.
  test('keeps --space-5 between the glyph field and the wordmark', async ({ page }) => {
    await page.goto('/')
    const space = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--space-5')))
    expect(space).toBe(32)
    const [field, mark] = await Promise.all([footer(page).locator('.hero-copy').boundingBox(), wordmark(page).boundingBox()])
    if (!field || !mark) throw new Error('the footer has no hero copy or wordmark box')
    expect(field.y + field.height + space).toBeLessThanOrEqual(mark.y)
  })
})

test.describe('the footer caption', () => {
  // No board covers 1024 to 1439, where the column holds fewer than 160 columns: the count shows only from 1440.
  for (const [width, shown] of [
    [1920, true],
    [1440, true],
    [1439, false],
    [1280, false],
    [1024, false]
  ] as const) {
    test(`at ${width} ${shown ? 'prints' : 'leaves out'} the column count`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/')
      const cols = footer(page).getByText(words.footer.cols, { exact: true })
      await (shown ? expect(cols).toBeVisible() : expect(cols).toBeHidden())
    })
  }
})

test.describe('the footer at 1440', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('draws the wordmark 1280 x 240 from the white wordmark the brand ships', async ({ page }) => {
    await page.goto('/')
    expect(await wordmark(page).boundingBox()).toEqual({ x: 80, y: expect.any(Number), width: 1280, height: 240 })
    await expect(wordmark(page)).toHaveAttribute('role', 'img')
    await expect(wordmark(page)).toHaveAttribute('aria-label', 'ghostframe')
    const mask = await wordmark(page).evaluate(el => getComputedStyle(el).maskImage)
    expect(mask).toContain('/brand/ghostframe-wordmark-white.svg')
    expect((await page.request.get('/brand/ghostframe-wordmark-white.svg')).ok()).toBe(true)
  })

  test('names the licence and version from the facts, and the disclaimer, with the motion switch in the small print', async ({ page }) => {
    await page.goto('/')
    const print = footer(page).locator('[data-small-print]')
    await expect(print).toContainText(words.footer.licence.replace('{licence}', licence))
    await expect(print).toContainText(words.footer.disclaimer)
    await expect(print).toContainText(words.footer.version.replace('{version}', version))
    // The switch sits under the small print, on its left edge.
    const button = footer(page).locator('[data-motion-switch]')
    await expect(button).toBeVisible()
    const [printBox, buttonBox] = await Promise.all([print.boundingBox(), button.boundingBox()])
    expect(buttonBox?.x).toBe(printBox?.x)
    expect(buttonBox!.y).toBeGreaterThan(printBox!.y + printBox!.height)
    await expect(footer(page).locator('[data-title-block]')).toContainText(words.footer.label)
  })

  test('carries the link list the menu button jumps to, with the four sections, Source and Docs', async ({ page }) => {
    await page.goto('/')
    const list = page.locator('#site-menu')
    await expect(list).toHaveCount(1)
    expect(await list.evaluate(el => el.closest('footer') !== null)).toBe(true)
    const hrefs = await list.getByRole('link').evaluateAll(links => links.map(a => a.getAttribute('href')))
    for (const link of words.nav.links) expect(hrefs).toContain(link.href)
    expect(hrefs).toContain(repository)
    expect(hrefs).toContain(`${repository}/tree/main/docs`)
  })

  test('paints the glyph field only once the footer nears view, loading its data no sooner', async ({ page }) => {
    const requests: string[] = []
    page.on('request', request => requests.push(new URL(request.url()).pathname))
    // On the release notes: the landing page's hero paints its own field from the same data at load (ruling 5).
    await farFooter(page, '/releases/')
    await page.goto('/releases/')
    await expect(footer(page).locator('[data-title-block]')).toHaveAttribute('data-measured', '')
    await page.waitForLoadState('networkidle')
    expect(requests.filter(path => path.includes('field'))).toEqual([])
    await expect(footer(page).locator('canvas[data-field]')).not.toHaveAttribute('data-field-ready')
    await footer(page).scrollIntoViewIfNeeded()
    await expect(footer(page).locator('canvas[data-field]')).toHaveAttribute('data-field-ready', '1')
    expect(requests.filter(path => path.includes('field')).length).toBeGreaterThan(0)
    const canvas = await footer(page)
      .locator('canvas[data-field]')
      .evaluate(el => ({ width: el instanceof HTMLCanvasElement ? el.width : 0, box: el.getBoundingClientRect().width, dpr: devicePixelRatio }))
    expect(canvas).toEqual({ width: 1120 * Math.min(2, canvas.dpr), box: 420, dpr: canvas.dpr })
  })

  test('fails loudly when the glyph field finds no canvas to paint, instead of leaving the footer blank', async ({ page }) => {
    await page.route(
      url => url.pathname === '/',
      async route => {
        const response = await route.fetch()
        await route.fulfill({ response, body: (await response.text()).replace('<canvas data-field', '<canvas') })
      }
    )
    const error = page.waitForEvent('pageerror')
    await page.goto('/')
    await footer(page).scrollIntoViewIfNeeded()
    expect((await error).message).toContain('canvas[data-field]')
  })

  test.describe('without JavaScript', () => {
    test.use({ javaScriptEnabled: false })

    test('parks the light, and the links work', async ({ page }) => {
      await page.goto('/')
      await wordmark(page).scrollIntoViewIfNeeded()
      const rest = await parked(page)
      expect(near(await centre(page, 'wordmark'), rest.wordmark)).toBe(true)
      expect(near(await centre(page, 'soft'), rest.soft)).toBe(true)
      await page.locator('#site-menu').getByRole('link', { name: words.nav.links[3]!.long!, exact: true }).click()
      await expect(page).toHaveURL(/\/releases\/$/)
    })
  })
})

// ADR 0033: the footer's inline style hides it until footer.css shows it (Firefox and Safari draw the content after a
// body stylesheet before it loads). If footer.css never arrives, a CSS fail-safe shows it after --enter-fail-safe, so
// its links are never hidden for good, from screen readers either.
test.describe('when footer.css never loads', () => {
  test('the footer shows after the fail-safe, links and all', async ({ page }) => {
    await page.route('**/_astro/footer.*.css', route => route.abort())
    await page.goto('/404.html')
    // By its attribute: hidden, it is out of the accessibility tree, so its role finds nothing yet.
    const element = page.locator('[data-footer]')
    await expect(element).toBeAttached()
    expect(await element.evaluate(el => getComputedStyle(el).visibility)).toBe('hidden')
    await expect.poll(() => element.evaluate(el => getComputedStyle(el).visibility), { timeout: 10_000 }).toBe('visible')
    await expect(footer(page).getByRole('link', { name: words.nav.docs })).toBeVisible()
  })
})

test('with footer.css loaded, the footer shows at once and its fail-safe is gone', async ({ page }) => {
  await page.goto('/404.html', { waitUntil: 'load' })
  expect(await footer(page).evaluate(el => getComputedStyle(el).visibility)).toBe('visible')
  expect(await footer(page).evaluate(el => el.getAnimations().length)).toBe(0)
})
