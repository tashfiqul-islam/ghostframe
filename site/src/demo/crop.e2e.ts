// The 390 crop (HANDOFF 7.1; Page-390-a): a swipe across the crop moves the two-tab view switch and the pager with it,
// and a tap on the switch scrolls the crop. The crop is a tab stop only where it scrolls.
import { expect, test, type Page } from '@playwright/test'

import { words } from '../content/words'

const { demo } = words
const section = (page: Page) => page.locator('section#demo')
const crop = (page: Page) => section(page).locator('[data-crop]')
const view = (page: Page, name: string) => section(page).getByRole('tablist', { name: demo.views }).getByRole('tab', { name, exact: true })
const pager = (page: Page) => section(page).locator('[data-pager]')
const swipe = (at: number) => demo.swipe.replace('{at}', String(at)).replace('{of}', '2')

test.describe('the demo crop at 390', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

  test('at 390 a swipe syncs the two-tab switch', async ({ page }) => {
    await page.goto('/')
    await crop(page).scrollIntoViewIfNeeded()
    await expect(view(page, demo.conversation)).toHaveAttribute('aria-selected', 'true')
    await expect(pager(page)).toHaveText(swipe(1))
    // A real touch swipe, right to left across the crop.
    const box = (await crop(page).boundingBox())!
    const cdp = await page.context().newCDPSession(page)
    // One finger from near the right edge, 300 px to the left in ten moves, one after another.
    const point = (i: number) => [{ x: box.x + box.width - 20 - i * 30, y: box.y + box.height / 2 }]
    await Array.from({ length: 10 }, (_, i) => i + 1).reduce(
      (done, i) => done.then(() => cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: point(i) })),
      cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(0) })
    )
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect(view(page, demo.pane)).toHaveAttribute('aria-selected', 'true')
    await expect(view(page, demo.conversation)).toHaveAttribute('aria-selected', 'false')
    await expect(pager(page)).toHaveText(swipe(2))
    // The swipe's fling settles (two reads 100 ms apart agree), then a tap on Conversation scrolls the crop back.
    await expect
      .poll(() =>
        crop(page).evaluate(el => {
          const before = el.scrollLeft
          return new Promise(done => setTimeout(() => done(before === el.scrollLeft), 100))
        })
      )
      .toBe(true)
    await view(page, demo.conversation).tap()
    await expect.poll(() => crop(page).evaluate(el => el.scrollLeft)).toBe(0)
    await expect(view(page, demo.conversation)).toHaveAttribute('aria-selected', 'true')
    await expect(pager(page)).toHaveText(swipe(1))
    // And Pane scrolls it to the pane.
    await view(page, demo.pane).tap()
    await expect.poll(() => crop(page).evaluate(el => Math.abs(el.scrollLeft - el.querySelector<HTMLElement>('[data-pane]')!.offsetLeft) <= 1)).toBe(true)
    await expect(pager(page)).toHaveText(swipe(2))
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
  })

  test('the crop scrolls, so it is a tab stop', async ({ page }) => {
    await page.goto('/')
    await expect(crop(page)).toHaveAttribute('tabindex', '0')
  })
})

test.describe('the demo crop at 1440', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('nothing scrolls, so the crop is no tab stop; at 390 it is one again', async ({ page }) => {
    await page.goto('/')
    expect(await crop(page).evaluate(el => el.scrollWidth > el.clientWidth)).toBe(false)
    await expect(crop(page)).not.toHaveAttribute('tabindex', /.*/)
    await page.setViewportSize({ width: 390, height: 844 })
    await expect(crop(page)).toHaveAttribute('tabindex', '0')
  })
})
