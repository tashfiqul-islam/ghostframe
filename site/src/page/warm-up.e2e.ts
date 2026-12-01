import { expect, test, type Page } from '@playwright/test'

// The warm-up (warm-up.ts): from load it draws, unseen, the effects the footer and the docked bar first
// draw far down the page, so the browser compiles their GPU shaders then and not in the first frame after a jump to
// the footer (tests/inp.e2e.ts at 1440). It draws the same effects as the real ones or it warms nothing.
const warmUp = '[data-warm-up]'

declare global {
  interface Window {
    warmUpShown: boolean
  }
}

/** Puts a copy of the served warm-up back in the page, hidden, so its styles can be read after it has left. */
async function servedCopy(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const served = new DOMParser().parseFromString(await (await fetch('/')).text(), 'text/html')
    const box = served.querySelector('[data-warm-up]')
    if (!box) throw new Error('the served page has no [data-warm-up]')
    document.body.append(document.adoptNode(box))
  })
}

test.describe('the warm-up', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('draws the footer light, the glow and the docked bar backdrop exactly as they are drawn', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator(warmUp)).toHaveCount(0)
    await servedCopy(page)
    const style = (selector: string, property: string) =>
      page
        .locator(selector)
        .first()
        .evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), property)
    const pairs: [string, string, string][] = [
      ['[data-warm="light"]', '[data-light="wordmark"]', 'background-image'],
      ['[data-warm="glow"]', 'footer .glow i', 'background-image'],
      ['[data-warm="glow"]', 'footer .glow i', 'filter'],
      ['[data-warm="glow"]', 'footer .glow i', 'width'],
      ['[data-warm="glow"]', 'footer .glow i', 'height'],
      ['[data-warm="bar"]', '[data-docked-bar]', 'backdrop-filter'],
      ['[data-warm="bar"]', '[data-docked-bar]', 'background-color']
    ]
    const read = await Promise.all(pairs.map(([warm, real, property]) => Promise.all([style(`${warmUp} ${warm}`, property), style(real, property)])))
    pairs.forEach(([warm, , property], i) => {
      const [value, drawn] = read[i]!
      expect(value, `${warm} ${property}`).not.toBe('none')
      expect(value, `${warm} ${property}`).toBe(drawn)
    })
  })

  test('is drawn, then leaves the page, and is never seen, takes no space and no pointer', async ({ page }) => {
    await page.addInitScript(() => {
      window.warmUpShown = false
      new MutationObserver(records => {
        for (const r of records) if (r.target instanceof HTMLElement && r.target.matches('[data-warm-up]') && !r.target.hidden) window.warmUpShown = true
      }).observe(document, { subtree: true, attributeFilter: ['hidden'] })
    })
    await page.goto('/')
    const box = page.locator(warmUp)
    await expect(box).toHaveCount(0)
    expect(await page.evaluate(() => window.warmUpShown), 'the warm-up was shown before it left').toBe(true)
    await servedCopy(page)
    await expect(box).toHaveAttribute('aria-hidden', 'true')
    const style = await box.evaluate(el => {
      const s = getComputedStyle(el)
      return { position: s.position, opacity: Number(s.opacity), pointer: s.pointerEvents }
    })
    expect(style.position).toBe('fixed')
    expect(style.pointer).toBe('none')
    // Above 0, or Chrome draws nothing and compiles nothing; under half of one 8-bit step, so no pixel changes.
    expect(style.opacity).toBeGreaterThan(0)
    expect(style.opacity).toBeLessThan(0.5 / 255)
  })

  test('stays out without JavaScript', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1440, height: 900 } })
    const page = await context.newPage()
    await page.goto('/')
    await expect(page.locator(warmUp)).toBeHidden()
    await context.close()
  })
})
