// Tabs (wireTabs): a roving tabindex, the arrows and Home and End, and the selected tab mirrored in `?<param>=` with
// replaceState and read on load (HANDOFF 7.1). The demo's pane tabs use `param: 'pane'`.
import { expect, test, type Page } from '@playwright/test'

import { session } from '../content/session'
import { words } from '../content/words'

const tabs = session.pane.tabs
const list = (page: Page) => page.locator('section#demo').getByRole('tablist', { name: words.demo.paneTabs })
const tab = (page: Page, id: string) => {
  const { label, count } = tabs.find(t => t.id === id)!
  return list(page).getByRole('tab', { name: count ? `${label} ${count}` : label, exact: true })
}
const panel = (page: Page, id: string) => page.locator(`section#demo [data-pane-tab="${id}"]`)

/** Only `id`'s tab is selected and in the tab order, and only its panel shows. */
async function selected(page: Page, id: string): Promise<void> {
  await Promise.all(
    tabs.flatMap(t => [
      expect(tab(page, t.id)).toHaveAttribute('aria-selected', String(t.id === id)),
      expect(tab(page, t.id)).toHaveAttribute('tabindex', t.id === id ? '0' : '-1'),
      t.id === id ? expect(panel(page, t.id)).toBeVisible() : expect(panel(page, t.id)).toBeHidden()
    ])
  )
}

test.describe('the demo pane tabs', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('`?pane=files` opens the Files tab', async ({ page }) => {
    await page.goto('/?pane=files')
    await list(page).scrollIntoViewIfNeeded()
    await selected(page, 'files')
  })

  test('an unknown `?pane=` keeps the Timeline tab', async ({ page }) => {
    await page.goto('/?pane=nope')
    await selected(page, 'timeline')
  })

  test('a click selects a tab and mirrors it in the URL without a new history entry', async ({ page }) => {
    await page.goto('/')
    const length = await page.evaluate(() => history.length)
    await tab(page, 'sources').click()
    await selected(page, 'sources')
    expect(new URL(page.url()).searchParams.get('pane')).toBe('sources')
    expect(await page.evaluate(() => history.length)).toBe(length)
  })

  test('the arrows move and wrap, Home and End go to the ends, the selection follows focus', async ({ page }) => {
    await page.goto('/')
    await tab(page, 'timeline').focus()
    await page.keyboard.press('ArrowRight')
    await selected(page, 'files')
    await expect(tab(page, 'files')).toBeFocused()
    await page.keyboard.press('End')
    await selected(page, 'agents')
    await page.keyboard.press('ArrowRight')
    await selected(page, 'timeline')
    await page.keyboard.press('ArrowLeft')
    await selected(page, 'agents')
    await page.keyboard.press('Home')
    await selected(page, 'timeline')
    await expect(tab(page, 'timeline')).toBeFocused()
    expect(new URL(page.url()).searchParams.get('pane')).toBe('timeline')
  })

  test('each tab lies over its own label in the pane', async ({ page }) => {
    await page.goto('/')
    await list(page).scrollIntoViewIfNeeded()
    const seen = await Promise.all(
      tabs.map(async t => ({
        box: await tab(page, t.id).boundingBox(),
        label: await panel(page, 'timeline').evaluate(
          (pre, text) => {
            const walker = document.createTreeWalker(pre, NodeFilter.SHOW_TEXT)
            for (let node = walker.nextNode(); node; node = walker.nextNode()) {
              const at = node.textContent!.indexOf(text)
              if (at < 0) continue
              const range = document.createRange()
              range.setStart(node, at)
              range.setEnd(node, at + text.length)
              const r = range.getBoundingClientRect()
              return { x: r.x, y: r.y + r.height / 2, width: r.width }
            }
            throw new Error(`no ${text} in the pane`)
          },
          t.count ? `${t.label} ${t.count}` : t.label
        )
      }))
    )
    for (const { box, label } of seen) {
      expect(box!.x).toBeCloseTo(label.x, 0)
      expect(box!.width).toBeCloseTo(label.width, 0)
      // The label's middle inside the button.
      expect(label.y).toBeGreaterThan(box!.y)
      expect(label.y).toBeLessThan(box!.y + box!.height)
    }
  })
})
