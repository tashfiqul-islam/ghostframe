// The tooltip (Components "version chip · tooltip"; handoff-vs-export row 32): "Copies the command" over a COPY button,
// on a fine pointer's hover only. Esc closes it (WCAG 1.4.13); a touch never shows it.
import { expect, test, type Page } from '@playwright/test'

import { words } from '../content/words'

const copy = (page: Page) => page.locator('section#install [data-step="2"]').getByRole('button', { name: words.copy.label })
const tooltip = (page: Page) => page.getByRole('tooltip', { includeHidden: true })

/** Scrolls to the button and waits until its section has risen in (section.ts), so it stands still under the pointer. */
async function settled(page: Page): Promise<void> {
  await copy(page).scrollIntoViewIfNeeded()
  await expect(page.locator('section#install')).toHaveAttribute('data-entered', 'view')
  await expect
    .poll(() => page.locator('section#install').evaluate(s => s.getAnimations({ subtree: true }).filter(a => a instanceof CSSTransition).length))
    .toBe(0)
}

test.describe('the tooltip', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('shows on fine-pointer hover, over the button, and closes on Esc', async ({ page }) => {
    await page.goto('/')
    await expect(tooltip(page)).toBeHidden()
    await settled(page)
    await copy(page).hover()
    await expect(tooltip(page)).toBeVisible()
    await expect(tooltip(page)).toHaveText(words.copy.tooltip)
    const tip = (await tooltip(page).boundingBox())!
    const button = (await copy(page).boundingBox())!
    // Above the button, centred on it.
    expect(tip.y + tip.height).toBeLessThanOrEqual(button.y)
    expect(Math.abs(tip.x + tip.width / 2 - (button.x + button.width / 2))).toBeLessThanOrEqual(1)
    await page.keyboard.press('Escape')
    await expect(tooltip(page)).toBeHidden()
  })

  test('stays while the pointer moves onto it, and closes when the pointer leaves both', async ({ page }) => {
    await page.goto('/')
    // Hovered while the section still rose, the button moved from under the pointer and the hover never landed (CI).
    await settled(page)
    await copy(page).hover()
    await tooltip(page).hover()
    await expect(tooltip(page)).toBeVisible()
    await page.mouse.move(0, 0)
    await expect(tooltip(page)).toBeHidden()
  })
})

test.describe('the tooltip on touch', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

  test('never shows on touch', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.goto('/')
    await copy(page).scrollIntoViewIfNeeded()
    await copy(page).tap()
    await expect(copy(page)).toHaveText(words.copy.copied)
    await expect(tooltip(page)).toBeHidden()
  })
})
