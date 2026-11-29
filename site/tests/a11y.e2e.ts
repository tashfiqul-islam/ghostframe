import { AxeBuilder } from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { join } from 'node:path'
import { builtPages } from '#build/page-text/pages'
import { words } from '../src/content/words'

const pages = builtPages(join(import.meta.dirname, '..', 'dist'))

async function axeViolations(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
  return violations.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(', ')}`)
}

for (const path of pages) {
  test(`${path} has no axe violation at WCAG 2.2 AA`, async ({ page }) => {
    await page.goto(path)
    expect(await axeViolations(page)).toEqual([])
  })

  test.describe('at 390', () => {
    test.use({ viewport: { width: 390, height: 844 } })

    test(`${path} has no axe violation at WCAG 2.2 AA, with the menu sheet shut and open`, async ({ page }) => {
      await page.goto(path)
      expect(await axeViolations(page)).toEqual([])
      await page.getByRole('button', { name: words.nav.menu.open }).click()
      await expect(page.getByRole('dialog', { name: words.nav.menu.title })).toBeVisible()
      expect(await axeViolations(page)).toEqual([])
    })
  })

  test(`${path} runs no animation under reduced motion`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto(path)
    const running = await page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length)
    expect(running).toBe(0)
  })
}
