import { expect, test, type Page } from '@playwright/test'
import { join } from 'node:path'
import { builtPages } from '#build/page-text/pages'
import { readSiteTokens } from '#build/tokens/tokens'
import { words } from '../content/words'

const pages = builtPages(join(import.meta.dirname, '..', '..', 'dist'))
const bg = readSiteTokens(join(import.meta.dirname, '..', '..')).get('--bg')
if (!bg) throw new Error('tokens.css has no --bg')

/** The content box of `main`: its border box less its inline padding. */
async function contentBox(page: Page): Promise<{ x: number; width: number }> {
  return page.locator('main').evaluate(main => {
    const box = main.getBoundingClientRect()
    const style = getComputedStyle(main)
    const left = parseFloat(style.paddingLeft)
    const right = parseFloat(style.paddingRight)
    return { x: box.left + left, width: box.width - left - right }
  })
}

/** Every visible element in main that reaches past the window's sides, unless a box between it and main clips or
    scrolls it sideways (a stage's frame, a scrolling crop): what main's own clipping would hide from scrollWidth. */
function pastTheWindow(page: Page): Promise<string[]> {
  return page.locator('main').evaluate(main => {
    const width = document.documentElement.clientWidth
    const clipped = (el: Element) => {
      for (let up = el.parentElement; up && up !== main; up = up.parentElement) if (getComputedStyle(up).overflowX !== 'visible') return true
      return false
    }
    return [...main.querySelectorAll('*')]
      .filter(el => el.checkVisibility() && !clipped(el))
      .flatMap(el => {
        const box = el.getBoundingClientRect()
        return box.right > width + 0.5 || box.left < -0.5
          ? [`${el.tagName.toLowerCase()}.${el.className} ${Math.round(box.left)} to ${Math.round(box.right)}`]
          : []
      })
  })
}

test.describe('the page grid', () => {
  test('at 1440 the content box is 1280 px wide at x = 80, inside edge lines at x = 56 and 1383', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/')
    expect(await contentBox(page)).toEqual({ x: 80, width: 1280 })
    const edges = await page.locator('[data-edge-lines]').evaluate(element => {
      const box = element.getBoundingClientRect()
      const style = getComputedStyle(element)
      return { left: box.left, right: box.right - 1, widths: [style.borderLeftWidth, style.borderRightWidth] }
    })
    expect(edges).toEqual({ left: 56, right: 1383, widths: ['1px', '1px'] })
  })

  test('at 390 the margins are 20 px', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/')
    expect(await contentBox(page)).toEqual({ x: 20, width: 350 })
  })

  for (const width of [320, 390, 768, 1024, 1280, 1440, 1920]) {
    for (const path of pages) {
      test(`${path} does not scroll sideways at ${width}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 })
        await page.goto(path)
        const { scrollWidth, clientWidth } = await page.evaluate(() => {
          const root = document.documentElement
          return { scrollWidth: root.scrollWidth, clientWidth: root.clientWidth }
        })
        expect(scrollWidth).toBe(clientWidth)
      })

      test(`${path} has nothing in main past the window's sides at ${width}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 })
        await page.goto(path)
        expect(await pastTheWindow(page)).toEqual([])
      })
    }
  }

  test('the check sees an element in main past the window, even where main clips', async ({ page }) => {
    await page.goto('/')
    await page.locator('section#faq').evaluate(faq => {
      const wide = document.createElement('p')
      wide.className = 'too-wide'
      wide.textContent = 'wide'
      wide.style.width = '4000px'
      faq.append(wide)
    })
    expect(await pastTheWindow(page)).toEqual([expect.stringMatching(/^p\.too-wide /)])
  })

  test('below 1024 the check sees an element inside the hero stage past the window', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/')
    await page.locator('[data-stage-scaled]').evaluate(scaled => {
      const wide = document.createElement('p')
      wide.className = 'too-wide'
      wide.textContent = 'wide'
      wide.style.width = '4000px'
      scaled.append(wide)
    })
    expect(await pastTheWindow(page)).toEqual([expect.stringMatching(/^p\.too-wide /)])
  })

  for (const width of [1024, 1100, 1280]) {
    test(`every row numeral is whole and inside the page at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/')
      const cut = await page
        .locator('[data-ruler="row"] i')
        .evaluateAll(numerals =>
          numerals
            .map(i => ({ text: getComputedStyle(i, '::before').content, left: i.getBoundingClientRect().left, fits: i.scrollWidth <= i.clientWidth }))
            .filter(n => n.left < 0 || !n.fits)
        )
      expect(cut).toEqual([])
    })
  }

  // The NotFound artboard draws no overlay; src/not-found/search-frame.e2e.ts holds the 404 to that.
  for (const path of pages.filter(built => built !== '/404.html')) {
    test(`${path} lays its scanlines over the page as decoration that clicks pass through`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto(path)
      const fx = page.locator('[data-fx]')
      await expect(fx).toHaveAttribute('aria-hidden', 'true')
      // The h1 under the layer is what the pointer reaches at its centre.
      const hit = await page.locator('h1').evaluate(h1 => {
        const box = h1.getBoundingClientRect()
        return h1.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2))
      })
      expect(hit).toBe(true)
      // The scanlines: one 3 px tile, repeated down the page from its top (Page.astro).
      const layer = await fx.evaluate(element => ({ image: getComputedStyle(element).backgroundImage, size: getComputedStyle(element).backgroundSize }))
      expect(layer.image).toMatch(/^linear-gradient\(/)
      expect(layer.size.split(',')[0]?.trim()).toBe('100% 3px')
    })
  }

  // The reference pages carry <meta name="theme-color" content="#0B0B0E">, the page's Obsidian, --bg (handoff-vs-export
  // row 29); tokens.spec.ts holds --bg to the Components artboard.
  for (const path of pages) {
    test(`${path} tells the browser its colour, the page's background`, async ({ page }) => {
      await page.goto(path)
      await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', bg)
    })
  }

  test('a control under the scanlines takes the click', async ({ page }) => {
    await page.goto('/')
    // trial: Playwright's actionability check fails when another element would receive the click.
    await page.locator('section#top').getByRole('button', { name: words.copy.label }).click({ trial: true, timeout: 2000 })
  })

  test('the side vignette is drawn at 1440 and absent at 390', async ({ page }) => {
    const gradients = async (width: number) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/')
      return page.locator('[data-fx]').evaluate(element => getComputedStyle(element).backgroundImage.match(/(?:repeating-)?linear-gradient/g))
    }
    // The scanlines' tile, then at 1440 the vignette.
    expect(await gradients(1440)).toEqual(['linear-gradient', 'linear-gradient'])
    expect(await gradients(390)).toEqual(['linear-gradient'])
  })

  test.describe('with the page hidden under its overlay', () => {
    // The overlay alone over the page's background: an injected style, so the CSP is bypassed for this test only.
    test.use({ bypassCSP: true })

    for (const width of [1024, 1280, 1440]) {
      test(`no row ruler numeral shows inside the hero at ${width}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 })
        await page.goto('/')
        // The hero's art (its dot grid, glows and gradients) is left out of both shots, over the stage's own opaque
        // ground: Chrome dithers gradients, and the repaint beneath the stage that hiding the ruler causes re-rasters
        // them a colour step off, which would read as the ruler showing through. The sections after the hero are left out
        // too: the anatomy title block's cross reaches 4 px up into the hero's box, and that section rises in as it enters,
        // so a capture taken mid-rise and one taken after it differ there (task 10, fix round 2).
        await page.addStyleTag({
          content:
            '[data-fx] { display: none !important; } [data-hero] .art { visibility: hidden !important; } main section:not(#top), main section:not(#top) * { visibility: hidden !important; }'
        })
        const hero = await page.locator('section#top').boundingBox()
        if (!hero) throw new Error('no hero')
        // The ruler draws outside the content column: its numerals and edge lines, on both sides of the stage.
        const column = await contentBox(page)
        const height = Math.min(900 - hero.y, hero.height)
        const clips = [
          { x: 0, y: hero.y, width: column.x, height },
          { x: column.x + column.width, y: hero.y, width: width - column.x - column.width, height }
        ]
        const shown = await Promise.all(clips.map(clip => page.screenshot({ clip })))
        // The same pixels with the row ruler gone: nothing of it shows through the hero's stage.
        await page.addStyleTag({ content: '[data-ruler="row"] { visibility: hidden !important; }' })
        const hidden = await Promise.all(clips.map(clip => page.screenshot({ clip })))
        expect(hidden.map((shot, i) => shot.equals(shown[i]!))).toEqual([true, true])
      })
    }

    // Linux CI (run 46592323167): the scanlines were laid from the page's bottom, so a page 14 px shorter moved them a row
    // and the vignette test's row 450 became a dithered scanline row. They are laid from the top and hold still
    // whatever the page's height; row 450 falls between them.
    test('the scanlines hold still when the page grows, and row 450 falls between them', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 900 })
      await page.goto('/')
      await page.addStyleTag({ content: 'body > :not([data-fx]) { visibility: hidden !important; }' })
      const rows = () => page.screenshot({ clip: { x: 640, y: 446, width: 1, height: 9 } })
      const before = await rows()
      await page.locator('main').evaluate(main => (main.style.paddingBottom = '1px'))
      expect((await rows()).equals(before)).toBe(true)
      await page.locator('main').evaluate(main => (main.style.paddingBottom = '2px'))
      expect((await rows()).equals(before)).toBe(true)
      // Row 450 is no line: it matches the page with the overlay's scanlines taken away.
      const at450 = await page.screenshot({ clip: { x: 640, y: 450, width: 1, height: 1 } })
      await page.addStyleTag({ content: '[data-fx] { background: none !important; }' })
      expect((await page.screenshot({ clip: { x: 640, y: 450, width: 1, height: 1 } })).equals(at450)).toBe(true)
    })

    test('at 1280 the vignette ends at the edge line, so the space between it and the column is not darkened', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 900 })
      await page.goto('/')
      await page.addStyleTag({ content: 'body > :not([data-fx]) { visibility: hidden !important; }' })
      // The edge line stands --outset (24 px) outside the 1184 px column: at x 24. Between it and the column (x 48), at
      // x 40, the page must be as dark as in the middle of the column, at x 640, on the same row.
      const pixel = (x: number) => page.screenshot({ clip: { x, y: 450, width: 1, height: 1 } })
      expect((await pixel(40)).equals(await pixel(640))).toBe(true)
      // At 1440 the edge line is 56 px from the page's edge, so the fade still darkens x 40.
      await page.setViewportSize({ width: 1440, height: 900 })
      expect((await pixel(40)).equals(await pixel(720))).toBe(false)
    })
  })

  test('the skip link is the first focusable element and moves focus to main', async ({ page }) => {
    await page.goto('/')
    await page.keyboard.press('Tab')
    const skip = page.getByRole('link', { name: words.page.skip })
    await expect(skip).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.locator('main')).toBeFocused()
  })
})
