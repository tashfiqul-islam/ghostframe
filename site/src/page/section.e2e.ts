import { expect, test, type Page } from '@playwright/test'
import { words } from '../content/words'

/** Gives the short landing page room to scroll: 4000 px under the content. */
const lengthen = (page: Page) => page.locator('main').evaluate(main => (main.style.paddingBottom = '4000px'))
const scrollTo = (page: Page, y: number) => page.evaluate(top => window.scrollTo({ top, behavior: 'instant' }), y)
const pageTop = (page: Page, selector: string) => page.locator(selector).evaluate(el => el.getBoundingClientRect().top + scrollY)

/** Each child of the section: its opacity, transform, transition and layout offset. */
const children = (page: Page, selector: string) =>
  page.locator(`${selector} > :not(script, style)`).evaluateAll(list =>
    list.map(el => {
      const style = getComputedStyle(el)
      return {
        opacity: style.opacity,
        rise: style.transform === 'none' ? 0 : new DOMMatrix(style.transform).f,
        property: style.transitionProperty,
        duration: style.transitionDuration,
        delay: style.transitionDelay,
        top: el instanceof HTMLElement ? el.offsetTop : -1
      }
    })
  )

test.describe('a section', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('a section enters by transform only, 320 ms, 40 ms stagger', async ({ page }) => {
    await page.goto('/')
    await lengthen(page)
    // Below the fold: waiting, each child 8 px down and transparent.
    const before = await children(page, 'section#demo')
    expect(before.length).toBeGreaterThanOrEqual(3)
    before.forEach(child => {
      expect(child.opacity).toBe('0')
      expect(child.rise).toBe(8)
    })
    await scrollTo(page, (await pageTop(page, 'section#demo')) - 300)
    await expect(page.locator('section#demo')).toHaveAttribute('data-entered', '')
    // Entering: a transition of opacity and transform alone, 320 ms, each child 40 ms after the one before.
    ;(await children(page, 'section#demo')).forEach((child, i) => {
      expect(child.property).toBe('opacity, transform')
      expect(child.duration).toBe('0.32s, 0.32s')
      const delay = ['0s', '0.04s', '0.08s', '0.12s'][i]
      expect(child.delay).toBe(`${delay}, ${delay}`)
    })
    await expect.poll(async () => (await children(page, 'section#demo')).map(c => [c.opacity, c.rise])).toEqual(before.map(() => ['1', 0]))
    // The layout never moved: only transform and opacity changed.
    expect((await children(page, 'section#demo')).map(c => c.top)).toEqual(before.map(c => c.top))
  })

  test('the hero never enters by animation', async ({ page }) => {
    await page.goto('/')
    const hero = await children(page, 'section#top')
    expect(hero.map(c => [c.opacity, c.rise, c.duration])).toEqual(hero.map(() => ['1', 0, '0s']))
    await expect(page.locator('section#top')).not.toHaveAttribute('data-enter')
  })

  test('a section in view carries data-in-view, the heading echo gate, and loses it out of view', async ({ page }) => {
    await page.goto('/')
    await lengthen(page)
    const faq = page.locator('section#faq')
    await expect(faq).not.toHaveAttribute('data-in-view')
    await scrollTo(page, (await pageTop(page, 'section#faq')) - 300)
    await expect(faq).toHaveAttribute('data-in-view', '')
    await scrollTo(page, 0)
    await expect(faq).not.toHaveAttribute('data-in-view')
  })

  for (const mode of ['reduced motion', 'JavaScript off'] as const) {
    test.describe(mode, () => {
      test.use(mode === 'JavaScript off' ? { javaScriptEnabled: false } : {})

      test(`under reduced motion and with JS off every section is visible at once: ${mode}`, async ({ page }) => {
        if (mode === 'reduced motion') await page.emulateMedia({ reducedMotion: 'reduce' })
        await page.goto('/')
        const all = await page.locator('main section > :not(script, style)').evaluateAll(list =>
          list.map(el => {
            const style = getComputedStyle(el)
            return [style.opacity, style.transform]
          })
        )
        expect(all.length).toBeGreaterThan(10)
        expect(all).toEqual(all.map(() => ['1', 'none']))
      })
    })
  }
})

test.describe('with a coarse pointer', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

  test('the title-block label decodes on enter with a coarse pointer', async ({ page }) => {
    const label = `${words.titleBlock.file} 02 · ${words.demo.name} · ${words.demo.count}`
    // Records, from before the page loads, every text the aria-hidden clone shows, with the real text and its colour;
    // kept on <html> as an attribute, which the observer does not watch.
    await page.addInitScript(() => {
      new MutationObserver(() => {
        const root = document.documentElement
        const clone = document.querySelector('section#demo [data-decode-clone]')
        const el = clone?.parentElement
        if (!clone || !el) return
        const real = [...el.childNodes]
          .filter(n => n !== clone)
          .map(n => n.textContent)
          .join('')
        const line = `${clone.getAttribute('aria-hidden')}\t${clone.textContent}\t${real}\t${getComputedStyle(el).color}`
        root.dataset['seen'] = root.dataset['seen'] ? `${root.dataset['seen']}\n${line}` : line
      }).observe(document, { childList: true, characterData: true, subtree: true })
    })
    await page.goto('/')
    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true)
    await lengthen(page)
    const text = page.locator('section#demo [data-title-block] [data-label]')
    await scrollTo(page, (await pageTop(page, 'section#demo')) - 200)
    await expect(page.locator('section#demo')).toHaveAttribute('data-entered', '')
    // Entering: a transition of opacity and transform alone, 320 ms, each child 40 ms after the one before.
    ;(await children(page, 'section#demo')).forEach((child, i) => {
      expect(child.property).toBe('opacity, transform')
      expect(child.duration).toBe('0.32s, 0.32s')
      const delay = ['0s', '0.04s', '0.08s', '0.12s'][i]
      expect(child.delay).toBe(`${delay}, ${delay}`)
    })
    await expect(text.locator('[data-decode-clone]')).toHaveCount(0)
    await expect(text).toHaveText(label)
    const seen = await page.locator('html').getAttribute('data-seen')
    if (!seen) throw new Error('the clone never showed')
    const log = seen.split('\n').map(line => line.split('\t'))
    // The clone shows the label, four scrambled frames, then the label: five frames 30 ms apart.
    // One line per mutation batch; a frame can show in two batches in a row.
    const shown = log.map(([, clone]) => clone).filter((t, i, all) => t !== all[i - 1])
    expect(shown.at(-1)).toBe(label)
    expect(shown.filter(t => t !== label)).toHaveLength(4)
    for (const [hidden, , real, colour] of log) {
      expect(hidden).toBe('true')
      expect(real).toBe(label)
      expect(colour).toBe('rgba(0, 0, 0, 0)')
    }
    // Done: the real text shows again.
    expect(await text.evaluate(el => getComputedStyle(el).color)).not.toBe('rgba(0, 0, 0, 0)')
  })
})
