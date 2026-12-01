// The privacy section (Page-1440-b data-sec 9, Page-390-b data-sec 109): one statement, a fact (plan ruling 12), and
// the nested boxes that place ghostframe inside the session on your machine.
import { AxeBuilder } from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

import { siteData } from '#build/site-data/site-data'
import { words } from '../content/words'

const section = (page: Page) => page.locator('section#privacy')

test.describe('the privacy section', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('the privacy statement is facts.privacy.statement', async ({ page }) => {
    await page.goto('/')
    await expect(section(page).locator('[data-statement]')).toHaveText(siteData().facts.privacy.statement)
    await expect(section(page).getByText(words.privacy.checked)).toBeVisible()
    await Promise.all(words.privacy.diagram.map(said => expect(section(page).getByText(said, { exact: true })).toBeVisible()))
  })

  test('has no axe violations', async ({ page }) => {
    await page.goto('/')
    const results = await new AxeBuilder({ page }).include('section#privacy').analyze()
    expect(results.violations).toEqual([])
  })
})

test.describe('the privacy section at 390', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('the page never scrolls sideways', async ({ page }) => {
    await page.goto('/')
    await expect(section(page).locator('[data-statement]')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  })
})
