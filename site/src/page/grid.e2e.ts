import { expect, test, type Page } from '@playwright/test'
import { join } from 'node:path'
import { builtPages } from '../../build/page-text/pages'
import { words } from '../content/words'

const pages = builtPages(join(import.meta.dirname, '..', '..', 'dist'))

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
    }
  }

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

  test('the skip link is the first focusable element and moves focus to main', async ({ page }) => {
    await page.goto('/')
    await page.keyboard.press('Tab')
    const skip = page.getByRole('link', { name: words.page.skip })
    await expect(skip).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.locator('main')).toBeFocused()
  })
})
