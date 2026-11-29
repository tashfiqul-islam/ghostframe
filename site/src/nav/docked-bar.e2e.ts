import { expect, test, type Page } from '@playwright/test'

import { words } from '../content/words'

const bar = (page: Page) => page.locator('[data-docked-bar]')
const dockedNav = (page: Page) => page.getByRole('navigation', { name: words.nav.dockedLabel, exact: true })

/** Gives the short landing page room to scroll: 4000 px under the content. */
const lengthen = (page: Page) => page.locator('main').evaluate(main => (main.style.paddingBottom = '4000px'))
const scrollTo = (page: Page, y: number) => page.evaluate(top => window.scrollTo({ top, behavior: 'instant' }), y)
/** A docked bar corner in Page-1440-a: a 12 px box with a 2 px border, drawn 14 px. */
const dockCorner = (x: number, y: number) => ({ x, y, width: 14, height: 14, stroke: '2px' })

test.describe('the docked bar at 1440', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('draws its corners as Page-1440-a does: 14 px arms of a 2 px gold stroke, 2 px outside the bar', async ({ page }) => {
    await page.goto('/')
    await lengthen(page)
    await scrollTo(page, 200)
    await expect.poll(() => bar(page).boundingBox()).toEqual({ x: 176, y: 12, width: 1088, height: 56 })
    const corners = await bar(page)
      .locator(':scope > [data-corner]')
      .evaluateAll(list =>
        list.map(corner => {
          const r = corner.getBoundingClientRect()
          const style = getComputedStyle(corner)
          return { x: r.x, y: r.y, width: r.width, height: r.height, stroke: [style.borderTopWidth, style.borderBottomWidth].find(w => w !== '0px') }
        })
      )
    expect(corners).toEqual([dockCorner(174, 10), dockCorner(1252, 10), dockCorner(174, 56), dockCorner(1252, 56)])
  })

  test('is hidden and inert at the top of the page', async ({ page }) => {
    await page.goto('/')
    await expect(bar(page)).toHaveAttribute('inert', '')
    await expect(bar(page)).toHaveCSS('opacity', '0')
    // Inert: none of its links takes focus.
    await page.keyboard.press('Tab')
    expect(await bar(page).evaluate(el => el.contains(document.activeElement))).toBe(false)
  })

  test('after 96 px of scroll, shows as a 1088 x 56 px bar 12 px from the top, out of inert, over the page overlay', async ({ page }) => {
    await page.goto('/')
    await lengthen(page)
    await scrollTo(page, 90)
    await page.waitForTimeout(100)
    await expect(bar(page)).toHaveAttribute('inert', '')
    await scrollTo(page, 200)
    await expect(bar(page)).not.toHaveAttribute('inert')
    await expect(bar(page)).toHaveCSS('opacity', '1')
    await expect.poll(() => bar(page).boundingBox()).toEqual({ x: 176, y: 12, width: 1088, height: 56 })
    await expect(dockedNav(page).getByRole('link', { name: `${words.nav.links[0]!.n} ${words.nav.links[0]!.label}`, exact: true })).toBeVisible()
    // The page overlay (.fx) paints last with no z-index; the bar stacks over it on its token.
    const stack = await bar(page).evaluate(el => [getComputedStyle(el).zIndex, getComputedStyle(document.documentElement).getPropertyValue('--z-docked-bar')])
    expect(stack[0]).toBe(stack[1])
    expect(Number(stack[0])).toBeGreaterThan(0)
    await scrollTo(page, 0)
    await expect(bar(page)).toHaveAttribute('inert', '')
  })

  test('reads the row under the top of the window and the page total, with the progress line following the scroll', async ({ page }) => {
    await page.goto('/')
    await lengthen(page)
    await scrollTo(page, 1000)
    const readout = bar(page).locator('[data-readout]')
    await expect(readout).toHaveText(/^ROW \d{4} \/ \d{4}$/)
    const { total, max } = await page.evaluate(() => ({
      total: document.documentElement.scrollHeight,
      max: document.documentElement.scrollHeight - innerHeight
    }))
    await expect(readout).toHaveText(`ROW ${String(Math.floor(1000 / 16)).padStart(4, '0')} / ${String(Math.floor(total / 16)).padStart(4, '0')}`)
    const scale = () =>
      bar(page)
        .locator('[data-progress-line]')
        .evaluate(el => new DOMMatrix(getComputedStyle(el).transform).a)
    await expect.poll(scale).toBeCloseTo(1000 / max, 3)
    await scrollTo(page, 2000)
    await expect.poll(scale).toBeCloseTo(2000 / max, 3)
    await expect(readout).toHaveText(new RegExp(`^ROW ${String(Math.floor(2000 / 16)).padStart(4, '0')} /`))
  })

  test('moves its frame to Cockpit, marked as the location, while the cockpit section is in the middle of the window', async ({ page }) => {
    await page.goto('/')
    await lengthen(page)
    // The section sits near the top of the short page: room above too, so it can reach the middle of the window.
    await page.locator('main').evaluate(main => (main.style.paddingTop = '2000px'))
    const top = await page.locator('section#cockpit').evaluate(section => section.getBoundingClientRect().top + scrollY)
    await scrollTo(page, top - 420)
    const cockpit = dockedNav(page).getByRole('link', { name: `${words.nav.links[0]!.n} ${words.nav.links[0]!.label}`, exact: true })
    await expect(cockpit).toHaveAttribute('aria-current', 'location')
    await expect.poll(async () => Math.round((await bar(page).locator('[data-nav-frame]').boundingBox())!.x - (await cockpit.boundingBox())!.x)).toBe(0)
    await scrollTo(page, top + 3000)
    await expect(cockpit).not.toHaveAttribute('aria-current')
  })

  // Ruling: from status line up to cockpit, not from the demo to anatomy: those two share the Cockpit link, so which of
  // them the bar picks shows nowhere.
  test('scrolling up names the upper section', async ({ page }) => {
    await page.goto('/')
    await lengthen(page)
    await page.locator('main').evaluate(main => {
      main.style.paddingTop = '2000px'
      for (const section of main.querySelectorAll('section')) section.style.minHeight = '600px'
    })
    const cockpitBottom = await page.locator('section#cockpit').evaluate(el => el.getBoundingClientRect().bottom + scrollY)
    const statusTop = await page.locator('section#status-line').evaluate(el => el.getBoundingClientRect().top + scrollY)
    const link = (n: 0 | 1) => dockedNav(page).getByRole('link', { name: `${words.nav.links[n]!.n} ${words.nav.links[n]!.label}`, exact: true })
    // From below: the status line alone fills the middle of the window.
    await scrollTo(page, statusTop - 200)
    await expect(link(1)).toHaveAttribute('aria-current', 'location')
    // Up until the band (45 to 50 % of the window) holds the end of cockpit and the start of the status line.
    await scrollTo(page, Math.round((cockpitBottom + statusTop) / 2 - 0.475 * 900))
    await expect(link(0)).toHaveAttribute('aria-current', 'location')
    await expect(link(1)).not.toHaveAttribute('aria-current')
  })

  test.describe('without JavaScript', () => {
    test.use({ javaScriptEnabled: false })

    test('never shows', async ({ page }) => {
      await page.goto('/')
      await lengthen(page)
      await scrollTo(page, 200)
      expect(await page.evaluate(() => scrollY)).toBe(200)
      await expect(bar(page)).toHaveAttribute('inert', '')
      await expect(bar(page)).toHaveCSS('opacity', '0')
    })
  })
})

test.describe('the docked bar at 390', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('is not there: the phone has the menu sheet', async ({ page }) => {
    await page.goto('/')
    await expect(bar(page)).toBeHidden()
  })
})
