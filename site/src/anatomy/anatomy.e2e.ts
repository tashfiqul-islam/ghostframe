import { expect, test } from '@playwright/test'

import { siteData } from '#build/site-data/site-data'
import { samples } from '../content/session'
import { words } from '../content/words'

const { anatomy } = words
const cols = String(siteData().facts.paneDock.full)
const paneCols = String(samples.schematic.paneCols)

test.describe('the anatomy', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('draws the terminal to scale: 1 col = 5 px, 1 row = 9 px, its pane half the width', async ({ page }) => {
    await page.goto('/')
    const drawing = page.locator('#anatomy [data-schematic]')
    // Measure once the section holds still: it enters by a rise when it comes into view (section.ts), and a box read
    // mid-transition is off by a sub-pixel (Linux CI read 360.0001).
    await drawing.scrollIntoViewIfNeeded()
    await expect(page.locator('#anatomy')).toHaveAttribute('data-entered', /./)
    await page.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter(a => a.timeline === document.timeline && Number.isFinite(a.effect?.getComputedTiming().endTime))
          .map(a => a.finished)
      )
    )
    const box = await drawing.boundingBox()
    // 144 columns by 40 rows (Page-1440-a: 720 x 360).
    expect([box?.width, box?.height]).toEqual([Number(cols) * 5, 40 * 9])
    const pane = await drawing.locator('[data-part="C"]').boundingBox()
    expect(pane?.width).toBe(Number(paneCols) * 5)
    await expect(page.locator('#anatomy')).toContainText(anatomy.cols.replace('{cols}', cols))
    await expect(page.locator('#anatomy')).toContainText(anatomy.pane.text.replace('{paneCols}', paneCols))
    await expect(page.locator('#anatomy')).toContainText(anatomy.scale)
  })

  test('is static and light: a handful of elements, no animation, hatch and ticks in --line-2', async ({ page }) => {
    await page.goto('/')
    const drawing = page.locator('#anatomy [data-schematic]')
    const shape = await drawing.evaluate(el => ({
      elements: el.querySelectorAll('*').length,
      animations: el.getAnimations({ subtree: true }).length,
      hatch: ['A', 'C', 'D'].map(part => getComputedStyle(el.querySelector(`[data-part="${part}"]`)!).backgroundImage)
    }))
    expect(shape.elements).toBeLessThanOrEqual(16)
    expect(shape.animations).toBe(0)
    for (const image of shape.hatch) expect(image).toContain('rgb(42, 42, 52)')
  })

  test('keys its five parts A to E in the legend, beside the drawing', async ({ page }) => {
    await page.goto('/')
    const legend = page.locator('#anatomy [data-legend] li')
    await expect(legend).toHaveText(
      anatomy.parts.map(p => `${p.key} ${p.name} ${p.text.text}`),
      { useInnerText: true }
    )
    await expect(page.locator('#anatomy [data-schematic] [data-callout]')).toHaveText(anatomy.parts.map(p => p.key))
  })
})

test('at 390 the anatomy reads its short words, and only those', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  const section = page.locator('#anatomy')
  await Promise.all(
    anatomy.parts.flatMap(({ text }) => [
      expect(section.getByText(text.short, { exact: true })).toBeVisible(),
      expect(section.getByText(text.text, { exact: true })).toBeHidden()
    ])
  )
  await expect(section.getByText(anatomy.pane.short.replace('{paneCols}', paneCols), { exact: true })).toBeVisible()
  // The drawing fills the column, still 144 by 40 at 5 : 9 (Page-390-a: 350 x 175).
  const box = await section.locator('[data-schematic]').boundingBox()
  expect(box?.width).toBe(350)
  expect(box?.height).toBeCloseTo(175, 0)
})
