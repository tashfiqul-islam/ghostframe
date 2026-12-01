import { expect, test, type Page } from '@playwright/test'
import { siteData } from '#build/site-data/site-data'

// The 390 section picker (plan ruling 11; design inventory row 47): a native <select> in the rail's bar. Choosing a
// part scrolls its heading into view (at once under reduced motion); scrolling keeps the value on the part in view.
// Without JavaScript the picker is hidden and the rail's links are the jump list.

const { releases } = siteData()
const newest = releases[0]!
const article = (page: Page) => page.locator(`article[id="v${newest.version}"]`)
const picker = (page: Page) => article(page).locator('select[data-section-picker]')
const fixes = `#v${newest.version}-fixes`
const headingTop = (page: Page) => page.evaluate(id => document.getElementById(id)!.querySelector('h3')!.getBoundingClientRect().top, fixes.slice(1))

test.describe('the section picker at 390', () => {
  test.use({ viewport: { width: 390, height: 844 } })
  test.skip(!newest.groups.some(g => g.name === 'Fixes'), 'the newest release has no Fixes group')

  test('choosing Fixes scrolls its heading into view', async ({ page }) => {
    await page.goto('/releases/')
    await expect(picker(page)).toBeVisible()
    await picker(page).selectOption(fixes)
    await expect.poll(() => headingTop(page)).toBeLessThan(2)
    expect(await headingTop(page)).toBeGreaterThan(-2)
  })

  test('under reduced motion it jumps there at once', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/releases/')
    // Read in the same task as the change: an instant scroll has already landed.
    const top = await picker(page).evaluate((select: HTMLSelectElement, value) => {
      select.value = value
      select.dispatchEvent(new Event('change'))
      return document.getElementById(value.slice(1))!.querySelector('h3')!.getBoundingClientRect().top
    }, fixes)
    expect(Math.abs(top)).toBeLessThan(2)
  })

  test('scrolling keeps its value on the part in view', async ({ page }) => {
    await page.goto('/releases/')
    await page.evaluate(id => {
      const el = document.getElementById(id)!
      scrollTo(0, el.getBoundingClientRect().top + scrollY - innerHeight * 0.25)
    }, fixes.slice(1))
    await expect(picker(page)).toHaveValue(fixes)
  })
})

test.describe('the section picker without JavaScript', () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } })

  test('is hidden, and the rail links show as jump links', async ({ page }) => {
    await page.goto('/releases/')
    await expect(picker(page)).toBeHidden()
    const links = article(page).locator('[data-release-rail] a[data-part]')
    await expect(links.first()).toBeVisible()
    await expect(article(page).locator(`[data-release-rail] a[href="${fixes}"]`)).toBeVisible()
  })
})
