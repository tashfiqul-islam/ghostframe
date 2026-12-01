import { AxeBuilder } from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { join } from 'node:path'
import { builtPages } from '#build/page-text/pages'
import { words } from '../src/content/words'

const pages = builtPages(join(import.meta.dirname, '..', 'dist'))

/**
 * Brings every section in, as a visitor scrolling the page does, and waits for what that starts to end: until a
 * landing section enters (every one but the hero), its content waits at opacity 0, where axe cannot judge its
 * contrast at all (fix wave item 8). Animations without an end (ambient loops, scroll timelines) are left running. A
 * transition the scroll retargets (the release rail's marker) is cancelled, and its `finished` rejects: it has ended
 * too, so each is waited for until it settles.
 */
async function bringIn(page: Page): Promise<void> {
  // Only the landing page's sections enter (section.ts numbers their children's stagger, --i); the others always show.
  const entering = (await page.locator('main section > [style*="--i"]').count()) > 0
  for (const section of await page.locator('main section:not(#top)').all()) {
    await section.scrollIntoViewIfNeeded()
    if (entering) await expect(section).toHaveAttribute('data-entered', /./)
  }
  await page.evaluate(() =>
    Promise.allSettled(
      document
        .getAnimations()
        .filter(a => a.timeline === document.timeline && Number.isFinite(a.effect?.getComputedTiming().endTime))
        .map(a => a.finished)
    ).then(() => undefined)
  )
}

async function axeViolations(page: Page): Promise<string[]> {
  await bringIn(page)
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
