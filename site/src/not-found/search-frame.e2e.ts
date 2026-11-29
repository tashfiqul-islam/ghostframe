import { expect, test, type Page } from '@playwright/test'

import { siteData } from '../../build/site-data/site-data'
import { words } from '../content/words'

const { notFound, nav } = words
const { repository } = siteData().facts

const found = (page: Page) => page.getByRole('link', { name: notFound.found })
const readout = (page: Page) => page.locator('[data-frame-readout]')

/**
 * Moves the pointer to a point of the NotFound artboard (1440 x 900). The stage starts under the nav band, 96 px down
 * the artboard, and is scaled by k = width / 1440 below 1440.
 */
async function pointAt(page: Page, x: number, y: number): Promise<void> {
  const stage = await page.locator('[data-search-stage]').boundingBox()
  if (!stage) throw new Error('the 404 has no search stage')
  const k = stage.width / 1440
  await page.mouse.move(stage.x + x * k, stage.y + (y - 96) * k)
}

const readoutOf = (col: number, row: number) => notFound.readout.replace('{col}', String(col)).replace('{row}', String(row))

test.describe('the search frame', () => {
  for (const width of [1440, 1280]) {
    test(`at ${width} reveals the link once it covers the ghost, and hides it again`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/404.html')
      // At rest (the artboard's 816, 224) the frame stops short of the ghost.
      await expect(readout(page)).toHaveText(readoutOf(102, 14))
      await expect(found(page)).toBeHidden()
      await expect(page.locator('[data-found-link]')).toHaveAttribute('tabindex', '-1')

      // Frame at (936, 144): the pointer sits 208 px right of and 160 px below the frame's corner.
      await pointAt(page, 1144, 304)
      await expect(readout(page)).toHaveText(readoutOf(117, 9))
      await expect(found(page)).toBeVisible()
      await expect(found(page)).toHaveAttribute('tabindex', '0')
      await expect(found(page)).toHaveAttribute('href', '/')

      // Frame clamped to (192, 448), far left of the ghost.
      await pointAt(page, 400, 700)
      await expect(readout(page)).toHaveText(readoutOf(24, 28))
      await expect(found(page)).toBeHidden()
      await expect(page.locator('[data-found-link]')).toHaveAttribute('tabindex', '-1')
    })
  }

  test('at 1440 the pointer leaving the board returns the frame to rest', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/404.html')
    await pointAt(page, 1144, 304)
    await expect(found(page)).toBeVisible()
    // Up into the nav, off the board.
    await page.mouse.move(720, 40)
    await expect(readout(page)).toHaveText(readoutOf(102, 14))
    await expect(found(page)).toBeHidden()
  })

  test.describe('on a touch screen', () => {
    test.use({ hasTouch: true })
    test('at 1280 follows a touch, and a lifting finger leaves the frame where it found the ghost', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 900 })
      await page.goto('/404.html')
      await expect(readout(page)).toHaveText(readoutOf(102, 14))
      const stage = await page.locator('[data-search-stage]').boundingBox()
      if (!stage) throw new Error('the 404 has no search stage')
      const k = stage.width / 1440
      const touch = { pointerType: 'touch', bubbles: true, clientX: stage.x + 1144 * k, clientY: stage.y + (304 - 96) * k }
      const board = page.locator('[data-search-board]')
      await board.dispatchEvent('pointermove', touch)
      await expect(readout(page)).toHaveText(readoutOf(117, 9))
      await expect(found(page)).toBeVisible()
      await board.dispatchEvent('pointerleave', touch)
      await expect(readout(page)).toHaveText(readoutOf(117, 9))
      await expect(found(page)).toBeVisible()
    })
  })

  for (const width of [390, 768]) {
    test(`at ${width} the found link is a full-size target, focusable once found`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/404.html')
      await expect(found(page)).toBeHidden()
      // Scroll first: a scroll under a still mouse moves the frame too, and focus would scroll the link into view.
      await page.locator('[data-found-link]').evaluate(link => link.scrollIntoView({ block: 'center' }))
      await pointAt(page, 1144, 304)
      await expect(found(page)).toBeVisible()
      await expect(found(page)).toHaveAttribute('tabindex', '0')
      const box = await found(page).boundingBox()
      if (!box) throw new Error('the found link has no box')
      expect(box.width).toBeGreaterThanOrEqual(44)
      expect(box.height).toBeGreaterThanOrEqual(44)
      await found(page).focus()
      await expect(found(page)).toBeFocused()
    })
  }

  test('under reduced motion starts on the ghost, found, and stays there', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/404.html')
    await expect(readout(page)).toHaveText(readoutOf(117, 9))
    await expect(found(page)).toBeVisible()
    await expect(found(page)).toHaveAttribute('tabindex', '0')
    await pointAt(page, 400, 700)
    await expect(readout(page)).toHaveText(readoutOf(117, 9))
    await expect(found(page)).toBeVisible()
  })

  test.describe('without JavaScript', () => {
    test.use({ javaScriptEnabled: false })
    test('starts on the ghost, found, with the link focusable', async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto('/404.html')
      await expect(readout(page)).toHaveText(readoutOf(117, 9))
      await expect(found(page)).toBeVisible()
      await expect(found(page)).toHaveAttribute('tabindex', '0')
    })
  })
})

test.describe('the 404', () => {
  for (const width of [1440, 390]) {
    test(`at ${width} always offers the four exits`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/404.html')
      const exits = page.getByRole('main').getByRole('list', { name: notFound.exits })
      const releases = nav.links.find(link => link.key === 'releases')
      if (!releases?.long) throw new Error('the nav has no release notes link')
      const expected: [string, string][] = [
        [notFound.home, '/'],
        [nav.install.label, nav.install.href],
        [releases.long, releases.href],
        [nav.sourceShort, repository]
      ]
      await Promise.all(expected.map(([name, href]) => expect(exits.getByRole('link', { name, exact: true })).toHaveAttribute('href', href)))
      await expect(exits.getByRole('link')).toHaveCount(4)
    })
  }

  test('draws neither page overlay', async ({ page }) => {
    await page.goto('/404.html')
    await expect(page.locator('[data-fx]')).toHaveCount(0)
    await page.goto('/')
    await expect(page.locator('[data-fx]')).toHaveCount(1)
  })

  test('at 1440 numbers its stage rows 5 to 40 at x = 56 as the NotFound board does, with no page row ruler or edge lines', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/404.html')
    await expect(page.locator('[data-ruler="row"]')).toHaveCount(0)
    await expect(page.locator('[data-edge-lines]')).toHaveCount(0)
    const stage = await page.locator('[data-search-stage]').boundingBox()
    if (!stage) throw new Error('the 404 has no search stage')
    const numerals = await page.locator('[data-stage-rows] i').evaluateAll(list =>
      list.map(i => {
        const r = i.getBoundingClientRect()
        return { text: i.textContent, x: r.x, y: r.y, width: r.width, height: r.height, align: getComputedStyle(i).textAlign }
      })
    )
    // The board's numerals: 16 px boxes, right-aligned, at x 56 and y 178 + 80 n (the stage starts 96 px down).
    const expected = Array.from({ length: 8 }, (_, n) => ({
      text: String(5 * (n + 1)),
      x: stage.x + 56,
      y: stage.y + 82 + 80 * n,
      width: 16,
      height: 13,
      align: 'right'
    }))
    expect(numerals).toEqual(expected)
    await page.goto('/')
    await expect(page.locator('[data-ruler="row"]')).toHaveCount(1)
  })

  test('says what happened in the terminal line and the text', async ({ page }) => {
    await page.goto('/404.html')
    const main = page.getByRole('main')
    await expect(main.getByText(notFound.command)).toBeVisible()
    await expect(main.getByText(notFound.error)).toBeVisible()
    await expect(main.getByText(notFound.text)).toBeVisible()
  })
})
