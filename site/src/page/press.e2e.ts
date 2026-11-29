import { expect, test } from '@playwright/test'

// HANDOFF section 10: presses scale to 0.97 in 140 ms (rule 6), but nothing animates on an action started from the
// keyboard (rule 4), which wins over the boards' `.press:active`.
test.describe('a press', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('scales the motion switch to 0.97 under the mouse', async ({ page }) => {
    await page.goto('/')
    const button = page.locator('[data-motion-switch]')
    await expect(button).toBeVisible()
    await button.scrollIntoViewIfNeeded()
    const box = await button.boundingBox()
    if (!box) throw new Error('the motion switch has no box')
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await expect(button).toHaveCSS('transform', 'matrix(0.97, 0, 0, 0.97, 0, 0)')
    await page.mouse.up()
  })

  test('leaves the motion switch unscaled while Space holds it from the keyboard', async ({ page }) => {
    await page.goto('/')
    const button = page.locator('[data-motion-switch]')
    await expect(button).toBeVisible()
    // Tab through the page to the switch, as a keyboard user reaches it.
    const tabTo = async (left: number): Promise<void> => {
      if (await button.evaluate(el => el === document.activeElement)) return
      if (left === 0) throw new Error('the motion switch was not reached in 80 tabs')
      await page.keyboard.press('Tab')
      return tabTo(left - 1)
    }
    await tabTo(80)
    await page.keyboard.down('Space')
    expect(await button.evaluate(el => el.matches(':active'))).toBe(true)
    await expect(button).toHaveCSS('transform', 'none')
    await page.keyboard.up('Space')
  })
})
