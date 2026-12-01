import { expect, test, type Page } from '@playwright/test'

import { words } from '../content/words'

// The lens (HANDOFF 6.1): the hero's frame snaps to the cell under the pointer, the pupils follow it, and both return
// when it leaves. Points are the hero board's (Page-1440-a, 1440 x 900); the stage starts under the nav band, 96 px down
// the board, and is scaled by k = width / 1440 below 1440.

const { hero } = words

/** The hero stage's drawing: its page box and k. */
async function stage(page: Page): Promise<{ left: number; top: number; k: number }> {
  const box = await page.locator('#top [data-stage-scaled]').boundingBox()
  if (!box) throw new Error('the hero has no stage')
  return { left: box.x, top: box.y, k: box.width / 1440 }
}

/** Moves the pointer to a point of the hero board. */
async function pointAt(page: Page, x: number, y: number): Promise<void> {
  const { left, top, k } = await stage(page)
  await page.mouse.move(left + x * k, top + (y - 96) * k)
}

/** The frame's top-left corner on the hero board, from its page box. */
async function frameAt(page: Page): Promise<{ x: number; y: number }> {
  const { left, top, k } = await stage(page)
  const box = await page.locator('#top [data-frame]').boundingBox()
  if (!box) throw new Error('the hero has no frame')
  return { x: Math.round((box.x - left) / k), y: Math.round((box.y - top) / k + 96) }
}

/** Each pupil's transform as the browser computed it. */
const pupils = (page: Page) => page.locator('#top [data-pupil]').evaluateAll(list => list.map(p => getComputedStyle(p).transform))

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
/** HANDOFF:140-141: the frame's corner for a pointer at (px, py) on the board. */
const cellFor = (px: number, py: number) => ({
  x: clamp(Math.round((px - 288) / 8) * 8, 88, 776),
  y: clamp(Math.round((py - 224) / 16) * 16, 112, 208)
})
const REST = { x: 432, y: 144 }

test.describe('the lens', () => {
  for (const width of [1440, 1280, 1024]) {
    test(`at ${width} the frame snaps to the cell under the pointer`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/')
      expect(await frameAt(page)).toEqual(REST)
      await pointAt(page, 600, 400)
      expect(cellFor(600, 400)).toEqual({ x: 312, y: 176 })
      await expect.poll(() => frameAt(page)).toEqual(cellFor(600, 400))
      await expect(page.locator('[data-lens-readout]')).toHaveText(hero.readout.replace('{col}', '39').replace('{row}', '11'))
      // Far down and left: held inside the stage.
      await pointAt(page, 100, 700)
      expect(cellFor(100, 700)).toEqual({ x: 88, y: 208 })
      await expect.poll(() => frameAt(page)).toEqual(cellFor(100, 700))
      // The pointer readout names the pointer's own cell: column 12, row 37 counted from the top of the stage.
      await expect(page.locator('[data-pointer-readout]')).toHaveText(hero.pointer.replace('{col}', '12').replace('{row}', '37'))
    })
  }

  test('the frame follows on the 380 ms spring and leaves in 240 ms ease-out (handoff-vs-export rows 2 and 3)', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/')
    const lens = page.locator('#top [data-lens]').first()
    const timing = () => lens.evaluate(el => [getComputedStyle(el).transitionDuration, getComputedStyle(el).transitionTimingFunction])
    await pointAt(page, 600, 400)
    const [duration, curve] = await timing()
    expect(duration).toBe('0.38s')
    expect(curve).toMatch(/^linear\(/)
    await page.mouse.move(720, 40)
    expect(await timing()).toEqual(['0.24s', 'cubic-bezier(0.2, 0.8, 0.2, 1)'])
  })

  test('the pupils follow within ±9 and ±6 px and centre on leave', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/')
    // HANDOFF:144: (px - 720) / 40 and (py - 262) / 40, held to ±9 and ±6.
    await pointAt(page, 600, 400)
    await expect.poll(() => pupils(page)).toEqual(['matrix(1, 0, 0, 1, -3, 3.45)', 'matrix(1, 0, 0, 1, -3, 3.45)'])
    await pointAt(page, 100, 700)
    await expect.poll(() => pupils(page)).toEqual(['matrix(1, 0, 0, 1, -9, 6)', 'matrix(1, 0, 0, 1, -9, 6)'])
    // Up into the nav, off the hero: the frame returns to the eyes and the pupils to centre.
    await page.mouse.move(720, 40)
    await expect.poll(() => frameAt(page)).toEqual(REST)
    await expect.poll(() => pupils(page)).toEqual(['matrix(1, 0, 0, 1, 0, 0)', 'matrix(1, 0, 0, 1, 0, 0)'])
    await expect(page.locator('[data-pointer-readout]')).toHaveText(hero.offGrid)
  })

  test.describe('on a touch screen', () => {
    test.use({ hasTouch: true })

    test('touch: no lens, pupils centred', async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto('/')
      expect(await page.evaluate(() => matchMedia('(hover: hover) and (pointer: fine)').matches)).toBe(false)
      const { left, top, k } = await stage(page)
      await page.touchscreen.tap(left + 600 * k, top + (400 - 96) * k)
      await pointAt(page, 100, 700)
      await page.waitForTimeout(600)
      expect(await frameAt(page)).toEqual(REST)
      expect(await pupils(page)).toEqual(['none', 'none'])
    })
  })

  test.describe('under reduced motion', () => {
    test.use({ reducedMotion: 'reduce' })

    test('reduced motion: the frame jumps', async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto('/')
      await pointAt(page, 600, 400)
      // No easing: the frame is on the cell at once, and the pupils stay centred.
      expect(await frameAt(page)).toEqual(cellFor(600, 400))
      expect(
        await page
          .locator('#top [data-lens]')
          .first()
          .evaluate(el => getComputedStyle(el).transitionDuration)
      ).toBe('0s')
      expect(await pupils(page)).toEqual(['none', 'none'])
    })
  })

  test.describe('without JavaScript', () => {
    test.use({ javaScriptEnabled: false })

    test('the readout says `ptr · off grid` with JS off', async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto('/')
      await expect(page.locator('[data-pointer-readout]')).toHaveText(hero.offGrid)
      await expect(page.locator('[data-lens-readout]')).toHaveText(hero.readout.replace('{col}', '54').replace('{row}', '9'))
      expect(await frameAt(page)).toEqual(REST)
    })
  })

  test('at 390 the frame holds on the eyes', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/')
    const frame = page.locator('#top [data-frame]')
    const before = await frame.boundingBox()
    const box = await page.locator('#top').boundingBox()
    if (!before || !box) throw new Error('the hero has no frame')
    await page.mouse.move(box.x + 300, box.y + 500)
    await page.waitForTimeout(600)
    expect(await frame.boundingBox()).toEqual(before)
    // Page-390-a: the frame is 288 x 224 at x 51.
    expect([before.x, before.width, before.height]).toEqual([51, 288, 224])
  })
})

/** The frame's target, as lens.ts last wrote it on the lens around it (the CSS springs toward it). */
const target = (page: Page) =>
  page.locator('#top [data-frame]').evaluate(el => {
    const lens = el.closest<HTMLElement>('[data-lens]')
    if (!lens) throw new Error('the frame sits outside a [data-lens]')
    return lens.style.transform
  })

/** Where lens.ts last put the vertical crosshair line. */
const crosshairX = (page: Page) => page.locator('#top [data-crosshair="x"]').evaluate(el => (el instanceof HTMLElement ? el.style.transform : ''))

// Owner, 2026-11-30 (handoff-vs-export row 43): the command block travels with the frame, so the frame holds still
// while the pointer is on it, and COPY does not move as you reach for it; leaving the block, the frame follows again.
test.describe('the lens holds still while the pointer is on COPY', () => {
  for (const width of [1440, 1280]) {
    test(`at ${width} the frame keeps its place on the command block, and follows again off it`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/')
      await pointAt(page, 600, 400)
      await expect.poll(() => frameAt(page)).toEqual(cellFor(600, 400))
      const before = await target(page)
      const copy = await page.locator('#top [data-copy]').boundingBox()
      if (!copy) throw new Error('the hero has no COPY button')
      // Onto COPY, then a little across it, as a hand reaching for it does.
      await page.mouse.move(copy.x + copy.width / 2, copy.y + copy.height / 2)
      const crossOnCopy = await crosshairX(page)
      await page.mouse.move(copy.x + copy.width / 2 + 3, copy.y + copy.height / 2 + 2)
      await page.waitForTimeout(500)
      expect(await target(page)).toBe(before)
      expect(await frameAt(page)).toEqual(cellFor(600, 400))
      // Only the frame holds: the crosshair keeps following the pointer across the button.
      expect(await crosshairX(page)).not.toBe(crossOnCopy)
      await pointAt(page, 900, 300)
      await expect.poll(() => frameAt(page)).toEqual(cellFor(900, 300))
    })
  }

  test('keyboard focus on COPY never moves the frame', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/')
    await page.locator('#top [data-copy]').focus()
    await page.waitForTimeout(300)
    expect(await frameAt(page)).toEqual(REST)
  })
})

// lens.ts keeps the stage's box between moves: it must take the new one when the window resizes or the page scrolls.
test.describe('the lens after the stage moves', () => {
  test('snaps to the right cell after the window is resized under the pointer', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/')
    await pointAt(page, 600, 400)
    await expect.poll(() => frameAt(page)).toEqual(cellFor(600, 400))
    await page.setViewportSize({ width: 1440, height: 900 })
    await pointAt(page, 900, 300)
    await expect.poll(() => frameAt(page)).toEqual(cellFor(900, 300))
  })

  test('snaps to the right cell after the page scrolls under the pointer', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/')
    await pointAt(page, 600, 400)
    await expect.poll(() => frameAt(page)).toEqual(cellFor(600, 400))
    await page.mouse.wheel(0, 64)
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(64)
    await pointAt(page, 900, 300)
    await expect.poll(() => frameAt(page)).toEqual(cellFor(900, 300))
  })
})
