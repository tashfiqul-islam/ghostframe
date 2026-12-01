// The how-it-works section (Page-1440-b data-sec 8, Page-390-b data-sec 108): two paths out of one session, the
// status line's runtime named by StatusLineNeeds alone (plan ruling 3).
import { AxeBuilder } from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

import { siteData } from '#build/site-data/site-data'
import { words } from '../content/words'

const { statusLineNeeds } = siteData().facts
const section = (page: Page) => page.locator('section#how-it-works')

for (const [width, height] of [
  [1440, 900],
  [390, 844]
] as const) {
  test.describe(`the how-it-works section at ${width}`, () => {
    test.use({ viewport: { width, height } })

    test('the how-it-works runtime node is StatusLineNeeds', async ({ page }) => {
      await page.goto('/')
      const paths = section(page).locator('[data-path]')
      await expect(paths).toHaveCount(words.howItWorks.paths.length)
      await expect(paths.nth(0).locator('[data-node]')).toHaveCount(words.howItWorks.paths[0]!.length)
      const runtime = paths.nth(1).locator('[data-node]').nth(1).locator('[data-fact="status-line-needs"]:visible')
      await expect(runtime).toHaveText(statusLineNeeds)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    })
  })
}

test('the how-it-works section has no axe violations', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  const results = await new AxeBuilder({ page }).include('section#how-it-works').analyze()
  expect(results.violations).toEqual([])
})
