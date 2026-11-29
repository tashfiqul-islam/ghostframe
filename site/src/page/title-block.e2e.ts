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
      await expect(block(page)).toHaveAttribute('data-measured', '')
      await expect(block(page).locator('[data-rows]')).toHaveText(await realRange(page))
    })
  }

  test('at 390 replaces the 1440 range the build printed', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/')
    await expect(block(page)).toHaveAttribute('data-measured', '')
    await expect(block(page).locator('[data-rows]')).not.toHaveText(rowRange(...ROWS_AT_1440['02']!))
  })

  test('at 1280 counts the same rows as the row ruler beside it', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/')
    await expect(block(page)).toHaveAttribute('data-measured', '')
    const { sectionTop, rulerTop } = await block(page).evaluate(element => {
      const ruler = document.querySelector('[data-ruler="row"]')
      if (!ruler) throw new Error('no row ruler')
      return { sectionTop: element.closest('section')!.getBoundingClientRect().top + scrollY, rulerTop: ruler.getBoundingClientRect().top + scrollY }
    })
    // The ruler's ticks fall on real 16 px rows of the page, so its row n is page y 16n.
    expect(rulerTop % 16).toBe(0)
    const from = Number((await block(page).locator('[data-rows]').textContent())?.split(' ')[0])
    expect(from).toBe(Math.floor(sectionTop / 16))
  })

  test.describe('without JavaScript', () => {
    test.use({ javaScriptEnabled: false })

    test('keeps the 1440 range the build printed', async ({ page }) => {
      await page.goto('/')
      await expect(block(page).locator('[data-rows]')).toHaveText(rowRange(...ROWS_AT_1440['02']!))
    })
  })
})
