// The FAQ (Page-1440-b data-sec 10, Page-390-b data-sec 110; HANDOFF 7.4): native disclosures, several open at once,
// the first two open (plan ruling 4). An answer fades in and rises on a pointer open only; nothing animates from the
// keyboard, and its height never animates.
import { AxeBuilder } from '@axe-core/playwright'
import { expect, test, type Locator, type Page } from '@playwright/test'

import { siteData } from '#build/site-data/site-data'
import { faq } from '../content/faq'

const { undoCommand } = siteData().facts
const section = (page: Page) => page.locator('section#faq')
const items = (page: Page) => section(page).locator('details')
const text = (wording: (typeof faq)[number]['a']) => (typeof wording === 'string' ? wording : wording.text)
/** The answer's running animation names, or none. */
const animation = (item: Locator) => item.locator('[data-answer]').evaluate(el => getComputedStyle(el).animationName)

/** Opens `item` from the keyboard and holds that nothing in it animates. */
async function openByKey(page: Page, item: Locator, key: 'Enter' | 'Space') {
  await item.locator('summary').focus()
  await page.keyboard.press(key)
  await expect(item).toHaveAttribute('open', '')
  expect(await animation(item)).toBe('none')
  expect(await item.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0)
}

test.describe('the FAQ', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test("the FAQ's first two are open, several can be open, and opening from the keyboard does not animate", async ({ page }) => {
    await page.goto('/')
    await expect(items(page)).toHaveCount(faq.length)
    expect(await items(page).evaluateAll(all => all.map(d => d.hasAttribute('open')))).toEqual(faq.map((_, i) => i < 2))
    // Several open: a pointer opens the third, and the first two stay open; the answer rises in.
    const third = items(page).nth(2)
    await third.locator('summary').click()
    await expect(third).toHaveAttribute('open', '')
    expect(await items(page).evaluateAll(all => all.slice(0, 3).map(d => d.hasAttribute('open')))).toEqual([true, true, true])
    expect(await animation(third)).not.toBe('none')
    // From the keyboard: Enter and Space open at once, with no animation.
    await openByKey(page, items(page).nth(3), 'Enter')
    await openByKey(page, items(page).nth(4), 'Space')
    // Closed by the keyboard and opened again by the keyboard after a pointer open: still no animation.
    await third.locator('summary').focus()
    await page.keyboard.press('Enter')
    await expect(third).not.toHaveAttribute('open')
    await page.keyboard.press('Enter')
    await expect(third).toHaveAttribute('open', '')
    expect(await animation(third)).toBe('none')
  })

  test('answer 7 names no runtime', async ({ page }) => {
    await page.goto('/')
    const seventh = items(page).nth(6)
    await seventh.locator('summary').click()
    const answer = seventh.locator('[data-answer]')
    await expect(answer).toHaveText(text(faq[6]!.a))
    expect(await answer.innerText()).not.toMatch(/\b(?:Bun|Node|Deno)\b/)
  })

  test("answer 3's command is facts.undoCommand, as code", async ({ page }) => {
    await page.goto('/')
    const third = items(page).nth(2)
    await third.locator('summary').click()
    await expect(third.locator('[data-answer] code')).toHaveText(undoCommand)
  })

  test('has no axe violations, every answer open', async ({ page }) => {
    await page.goto('/')
    await items(page).evaluateAll(all => all.forEach(d => d.setAttribute('open', '')))
    const results = await new AxeBuilder({ page }).include('section#faq').analyze()
    expect(results.violations).toEqual([])
  })
})

test.describe('the FAQ under reduced motion', () => {
  test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })

  test('a pointer open does not animate', async ({ page }) => {
    await page.goto('/')
    const third = items(page).nth(2)
    await third.locator('summary').click()
    await expect(third).toHaveAttribute('open', '')
    expect(await animation(third)).toBe('none')
  })
})

test.describe('the FAQ at 390', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('answer 1 reads its short form, the ghost is not drawn, and the page never scrolls sideways', async ({ page }) => {
    await page.goto('/')
    const first = faq[0]!.a
    if (typeof first === 'string') throw new Error('answer 1 has a short form (Page-390-b)')
    expect(await items(page).nth(0).locator('[data-answer]').innerText()).toBe(first.short)
    await expect(section(page).locator('[data-faq-ghost]')).toBeHidden()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  })
})
