// The compatibility section (Page-1440-b data-sec 7, Page-390-b data-sec 107; HANDOFF section 6, row 7): the board's
// environments, each with the mark and note docs/guide/compatibility.md gives it (facts.compatibility).
import { AxeBuilder } from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

import { siteData } from '#build/site-data/site-data'
import { compatibilityRows } from '../content/compatibility'
import { words } from '../content/words'

const rows = compatibilityRows(siteData().facts.compatibility)
const section = (page: Page) => page.locator('section#compatibility')
const label = (wording: (typeof rows)[number]['label']) => (typeof wording === 'string' ? wording : wording.text)

test.describe('the compatibility section', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('the matrix marks are facts.compatibility', async ({ page }) => {
    await page.goto('/')
    const shown = section(page).locator('[data-row]')
    await expect(shown).toHaveCount(rows.length)
    expect(await shown.locator('[data-label]').allInnerTexts()).toEqual(rows.map(row => label(row.label)))
    expect(await shown.locator('[data-mark]').allInnerTexts()).toEqual(rows.map(row => row.mark))
  })

  test("the guide's notes print, their backticks as code", async ({ page }) => {
    await page.goto('/')
    const windows = rows.findIndex(row => row.surface === 'Windows Terminal (PowerShell, cmd)')
    const note = section(page).locator('[data-row]').nth(windows).locator('[data-note]')
    const guide = rows[windows]!.note
    if (typeof guide !== 'string') throw new Error("the Windows Terminal row's note is the guide's Notes cell")
    await expect(note).toHaveText(guide.replaceAll('`', ''))
    await expect(note.locator('code')).toHaveText('CLAUDE_CODE_ALT_SCREEN_FULL_REPAINT=1')
  })

  test('the title block counts the rows rendered', async ({ page }) => {
    await page.goto('/')
    const block = section(page).locator('[data-title-block] [data-label]')
    await expect(block.getByText(`${words.titleBlock.file} 07 · compatibility · ${rows.length} environments`)).toBeVisible()
  })

  test('has no axe violations', async ({ page }) => {
    await page.goto('/')
    const results = await new AxeBuilder({ page }).include('section#compatibility').analyze()
    expect(results.violations).toEqual([])
  })
})

test.describe('the compatibility section at 390', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('the short labels and count print, and the page never scrolls sideways', async ({ page }) => {
    await page.goto('/')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
    const short = (wording: (typeof rows)[number]['label']) => (typeof wording === 'string' ? wording : wording.short)
    expect(await section(page).locator('[data-row] [data-label]').allInnerTexts()).toEqual(rows.map(row => short(row.label)))
    const block = section(page).locator('[data-title-block] [data-label]')
    await expect(block.getByText(`${words.titleBlock.file} 07 · compatibility · ${rows.length}`, { exact: true })).toBeVisible()
  })
})
