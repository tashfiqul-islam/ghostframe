import { expect, test, type Page } from '@playwright/test'

import { siteData } from '#build/site-data/site-data'
import { words } from '../content/words'

// The hero's command block (ruling 1): the status line's command. The install section's blocks share the one listener.
const command = siteData().facts.statusLineCommand
const hero = (page: Page) => page.locator('section#top')
const { copy } = words

test.describe('the copy button', () => {
  test('is idle until pressed', async ({ page }) => {
    await page.goto('/')
    await expect(hero(page).getByRole('button', { name: copy.label })).toHaveText(copy.idle)
  })

  test('copies the command, says so, and returns to idle after 1.2 s', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.goto('/')
    const button = hero(page).getByRole('button', { name: copy.label })
    await button.click()
    await expect(button).toHaveText(copy.copied)
    await expect(hero(page).getByRole('status')).toHaveText(copy.saidCopied)
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(command)
    await expect(button).toHaveText(copy.idle, { timeout: 2000 })
  })

  test('pressed again while copied, stays copied for a full 1.2 s from the second press', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.clock.install()
    await page.goto('/')
    const button = hero(page).getByRole('button', { name: copy.label })
    await button.click()
    await expect(button).toHaveText(copy.copied)
    await page.clock.runFor(1000)
    await button.click()
    await expect(button).toHaveText(copy.copied)
    // The first press's 1.2 s has passed; the second's has not.
    await page.clock.runFor(400)
    await expect(button).toHaveText(copy.copied)
    await page.clock.runFor(900)
    await expect(button).toHaveText(copy.idle)
  })

  test('selects the command when the clipboard refuses, and says how to copy it', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new DOMException('denied', 'NotAllowedError')) } })
    })
    await page.goto('/')
    await hero(page).getByRole('button', { name: copy.label }).click()
    await expect(hero(page).getByRole('button', { name: copy.label })).toHaveText(copy.blocked)
    await expect(hero(page).getByRole('status')).toHaveText(copy.saidBlocked)
    expect(await page.evaluate(() => getSelection()?.toString())).toBe(command)
  })

  test('takes its words from the page and fails loudly when one is missing', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.route(
      url => url.pathname === '/',
      async route => {
        const response = await route.fetch()
        const html = await response.text()
        await route.fulfill({ response, body: html.replace(/(<button[^>]*data-copy[^>]*?) data-copied="[^"]*"/, '$1') })
      }
    )
    await page.goto('/')
    const error = page.waitForEvent('pageerror')
    await hero(page).getByRole('button', { name: copy.label }).click()
    expect((await error).message).toContain('data-copied')
  })

  test('copies a click that comes before the first-frame task, which never runs here', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    // The head script marks the first frame from a frame callback (motion/head.ts); with none, the page stays as it is
    // between its first paint and that task, for as long as the test needs.
    await page.addInitScript(() => {
      window.requestAnimationFrame = () => 0
    })
    await page.goto('/')
    await expect(page.locator('html')).not.toHaveAttribute('data-painted')
    const button = hero(page).getByRole('button', { name: copy.label })
    await button.click()
    await expect(button).toHaveText(copy.copied)
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(command)
  })
})

test.describe('the copy button at load', () => {
  // The page's stylesheet arriving late (a slow link) once let Chrome style the button with the browser's defaults
  // first, so its colour faded in from black: a query container on the body did it. Ten loads at once, as a busy
  // machine, each counting every transition the button starts from before the page parses.
  for (const motion of ['no-preference', 'reduce'] as const) {
    // @timing: its ten contexts run alone, after the other browser tests (playwright.config.ts).
    test(`starts no transition at load, its stylesheet late, under ${motion}`, { tag: '@timing' }, async ({ browser, baseURL }) => {
      if (!baseURL) throw new Error('playwright.config.ts names no baseURL')
      const load = async () => {
        const context = await browser.newContext({ baseURL, reducedMotion: motion, viewport: { width: 1440, height: 900 } })
        const page = await context.newPage()
        await page.addInitScript(() => {
          document.addEventListener(
            'transitionrun',
            event => {
              if (!(event.target instanceof Element) || !event.target.matches('[data-copy]')) return
              const root = document.documentElement
              root.dataset['copyTransitions'] = `${root.dataset['copyTransitions'] ?? ''}${event.propertyName} `
            },
            true
          )
        })
        // Its styles are first-viewport styles, inline in the page (stack.md, render path): only a late page brings
        // them late, so the page is what waits; while they arrive with its markup, the hazard this guards stays shut.
        await page.route(
          url => url.pathname === '/',
          async route => {
            await new Promise(resolve => setTimeout(resolve, 400))
            await route.continue()
          }
        )
        await page.goto('/')
        await page.waitForTimeout(300)
        const seen = await page.locator('html').getAttribute('data-copy-transitions')
        await context.close()
        return seen
      }
      expect(await Promise.all(Array.from({ length: 10 }, load))).toEqual(Array.from({ length: 10 }, () => null))
    })
  }
})

// Fix wave item 20: on a coarse pointer every COPY button and every demo pane tab takes a press 44 px across, its hit
// area grown around what is drawn; the drawn box stays the board's.
test.describe('on a touch screen', () => {
  test.use({ hasTouch: true })

  for (const width of [390, 1440]) {
    test(`at ${String(width)} the copy buttons and pane tabs have 44 px hit areas, their drawn boxes unchanged`, async ({ page, browser }) => {
      const targets = '[data-copy], [data-pane] [role="tab"]'
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/')
      // The pane's tabs show once the player arms them, after the first frame.
      await expect(page.locator('[data-pane] [role="tablist"]')).toHaveJSProperty('hidden', false)
      const areas = await page.locator(targets).evaluateAll(list =>
        list.map(el => {
          const hit = getComputedStyle(el, '::after')
          const box = el.getBoundingClientRect()
          return { width: parseFloat(hit.width), height: parseFloat(hit.height), drawn: [box.width, box.height] }
        })
      )
      expect(areas.length).toBeGreaterThan(5)
      for (const area of areas) {
        expect(area.width).toBeGreaterThanOrEqual(44)
        expect(area.height).toBeGreaterThanOrEqual(44)
      }
      // What is drawn: each box as a fine pointer sees it.
      const fine = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: false })
      const other = await fine.newPage()
      await other.goto('/')
      await expect(other.locator('[data-pane] [role="tablist"]')).toHaveJSProperty('hidden', false)
      const drawn = await other.locator(targets).evaluateAll(list => list.map(el => [el.getBoundingClientRect().width, el.getBoundingClientRect().height]))
      await fine.close()
      expect(areas.map(area => area.drawn)).toEqual(drawn)
    })
  }
})

// Fix wave item 21: COPY, the FAQ's questions, the install tabs and the demo pane tabs press (HANDOFF section 10) and
// take a hover on a fine pointer; COPY keeps its width from COPY to COPIED ✓; the range's handle grabs while held.
test.describe('presses and hovers', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('every one of them carries the press', async ({ page }) => {
    await page.goto('/')
    const missing = await page
      .locator('[data-copy], #faq summary, #install [role="tab"], [data-pane] [role="tab"]')
      .evaluateAll(list => list.filter(el => !el.classList.contains('press')).map(el => el.outerHTML.slice(0, 60)))
    expect(missing).toEqual([])
  })

  test('COPY takes the hover edge and keeps its width when it says COPIED ✓', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.goto('/')
    const button = hero(page).getByRole('button', { name: copy.label })
    const idle = (await button.boundingBox())!.width
    await button.hover()
    await expect.poll(() => button.evaluate(el => getComputedStyle(el).borderTopColor)).toBe('rgb(58, 58, 71)')
    await button.click()
    await expect(button).toHaveText(copy.copied)
    expect((await button.boundingBox())!.width).toBe(idle)
  })

  test("the range's handle shows grabbing while held", async ({ page }) => {
    await page.goto('/')
    const grabbing = await page.evaluate(() =>
      [...document.styleSheets].some(sheet => {
        try {
          return [...sheet.cssRules].some(rule => rule.cssText.includes(':active::-webkit-slider-thumb') && rule.cssText.includes('grabbing'))
        } catch {
          return false
        }
      })
    )
    expect(grabbing).toBe(true)
  })
})
