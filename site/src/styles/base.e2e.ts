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
// them by default), the page shifted while it loaded (CLS 0.0091 on desktop: the nav's end and the hero's art moved by
// a scrollbar's width). The page keeps the scrollbar's room from the first paint (base.css), so nothing moves. Three
// loads at Lighthouse's desktop size with the CPU slowed 8x: before the fix the shift came in most loads, at 71b6015 too.
// @timing: it slows the CPU and reads every frame of three loads, so it runs alone, after the other browser tests.
test('loading on a slow machine with scrollbars shown shifts nothing', { tag: '@timing' }, async ({ playwright, baseURL }) => {
  const browser = await playwright.chromium.launch({ channel: 'chrome', ignoreDefaultArgs: ['--hide-scrollbars'] })
  try {
    const loads = await [0, 1, 2].reduce<Promise<unknown[][]>>(
      (done, i) =>
        done.then(async all => {
          const context = await browser.newContext({ viewport: { width: 1350, height: 940 } })
          const page = await context.newPage()
          const cdp = await context.newCDPSession(page)
          await cdp.send('Emulation.setCPUThrottlingRate', { rate: 8 })
          await page.addInitScript(() => {
            const seen: number[] = []
            new PerformanceObserver(list => {
              for (const entry of list.getEntries()) if ('value' in entry && typeof entry.value === 'number') seen.push(entry.value)
              document.documentElement.dataset['shifts'] = JSON.stringify(seen)
            }).observe({ type: 'layout-shift', buffered: true })
          })
          await page.goto(`${baseURL ?? ''}/`)
          await page.waitForFunction(() => 'painted' in document.documentElement.dataset)
          await page.evaluate(() => document.fonts.ready)
          const shifts: unknown = await page.evaluate((): unknown => JSON.parse(document.documentElement.dataset['shifts'] ?? '[]'))
          await context.close()
          return [...all, [i, shifts]]
        }),
      Promise.resolve([])
    )
    expect(loads).toEqual([
      [0, []],
      [1, []],
      [2, []]
    ])
  } finally {
    await browser.close()
  }
})
