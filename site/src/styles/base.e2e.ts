import { join } from 'node:path'
import { expect, test } from '@playwright/test'

import { readSiteTokens } from '#build/tokens/tokens'

const tokens = readSiteTokens(join(import.meta.dirname, '..', '..'))

/** A token's #rrggbb value as the browser computes it, `rgb(r, g, b)`. */
function rgb(name: string): string {
  const hex = tokens.get(name)
  if (!hex || !/^#[0-9a-f]{6}$/.test(hex)) throw new Error(`the token files have no #rrggbb ${name}`)
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
  return `rgb(${String(r)}, ${String(g)}, ${String(b)})`
}

// Owner, 2026-11-30: selected text takes a neutral colour from the tokens, not the boards' gold.
test('selected text is neutral', async ({ page }) => {
  await page.goto('/')
  const selection = await page
    .locator('main p')
    .first()
    .evaluate(p => {
      const style = getComputedStyle(p, '::selection')
      return { background: style.backgroundColor, color: style.color }
    })
  expect(selection).toEqual({ background: rgb('--line-3'), color: rgb('--text') })
  expect(selection.background).not.toBe(rgb('--gold'))
})

// Linux CI (run 46598449538): on a slow machine whose browser shows its scrollbars, as Lighthouse's does (Playwright hides
// them by default), the first paint came before the parser had the content that makes the page scroll; the scrollbar
// arrived after it and the nav's end moved by its width (CLS 0.0091 on the desktop run). The page shows its scrollbar
// from the start, so it is as wide before it scrolls as after: hiding everything that makes it scroll changes nothing.
test('with scrollbars shown, the page is as wide before it scrolls as after', async ({ playwright, baseURL }) => {
  const browser = await playwright.chromium.launch({ channel: 'chrome', ignoreDefaultArgs: ['--hide-scrollbars'] })
  try {
    const page = await browser.newPage({ viewport: { width: 1350, height: 940 } })
    await page.goto(`${baseURL ?? ''}/`)
    const width = () => page.evaluate(() => document.documentElement.clientWidth)
    const scrolling = await width()
    await page.evaluate(() => document.querySelectorAll<HTMLElement>('main, footer').forEach(el => (el.style.display = 'none')))
    expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight)).toBe(true)
    expect(await width()).toBe(scrolling)
  } finally {
    await browser.close()
  }
})
