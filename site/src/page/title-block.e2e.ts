import { expect, test, type Page } from '@playwright/test'
import { words } from '../content/words'
import { ROWS_AT_1440, rowRange } from './title-block'

// The landing page's demo section opens with file 02's title block.
const label = `${words.titleBlock.file} 02 · ${words.demo.name} · ${words.demo.count}`
const block = (page: Page) => page.locator('[data-title-block]', { hasText: label })

/** The row range of the section around the title block, as HANDOFF section 5 defines it, read from the live layout. */
async function realRange(page: Page): Promise<string> {
  const [from, to] = await block(page).evaluate(element => {
    const section = element.closest('section')
    if (!section) throw new Error('the title block sits outside a section')
    const box = section.getBoundingClientRect()
    return [Math.floor((box.top + scrollY) / 16), Math.floor((box.bottom + scrollY) / 16)]
  })
  return rowRange(from, to)
}

test.describe('a title block', () => {
  for (const [width, height] of [
    [1440, 900],
    [390, 844]
  ] as const) {
    test(`reads its section's real row range at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await page.goto('/')
      const range = block(page).locator('[data-rows]')
      await expect(range).toHaveText(await realRange(page))
      expect(await range.textContent()).not.toBe(rowRange(...ROWS_AT_1440['02']!))
    })
  }

  test.describe('without JavaScript', () => {
    test.use({ javaScriptEnabled: false })

    test('keeps the 1440 range the build printed', async ({ page }) => {
      await page.goto('/')
      await expect(block(page).locator('[data-rows]')).toHaveText(rowRange(...ROWS_AT_1440['02']!))
    })
  })
})
