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

/** Entering: a transition of opacity and transform alone, 320 ms, each child 40 ms after the one before. */
async function expectEntering(page: Page, selector: string): Promise<void> {
  ;(await children(page, selector)).forEach((child, i) => {
    expect(child.property).toBe('opacity, transform')
    expect(child.duration).toBe('0.32s, 0.32s')
    const delay = ['0s', '0.04s', '0.08s', '0.12s'][i]
    expect(child.delay).toBe(`${delay}, ${delay}`)
  })
}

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
    await expect(page.locator('section#demo')).toHaveAttribute('data-entered', 'view')
    await expectEntering(page, 'section#demo')
    await expect.poll(async () => (await children(page, 'section#demo')).map(c => [c.opacity, c.rise])).toEqual(before.map(() => ['1', 0]))
    // The layout never moved: only transform and opacity changed.
    expect((await children(page, 'section#demo')).map(c => c.top)).toEqual(before.map(c => c.top))
  })

  test('the hero never enters by animation', async ({ page }) => {
    await page.goto('/')
    const hero = await children(page, 'section#top')
    expect(hero.map(c => [c.opacity, c.rise, c.duration])).toEqual(hero.map(() => ['1', 0, '0s']))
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
        const all = (await children(page, 'main section')).map(c => [c.opacity, c.rise])
        expect(all.length).toBeGreaterThan(10)
        expect(all).toEqual(all.map(() => ['1', 0]))
      })
    })
  }
  test('tabbing into a section that has not entered shows it at once, with no transition', async ({ page }) => {
    await page.goto('/')
    await lengthen(page)
    // A link at the start of the FAQ, below the fold, before its questions (each a tab stop): the keyboard reaches it in
    // one Tab from a link at the end of the section before it, with a spacer between them taller than the window, so
    // focusing the first leaves the FAQ out of view. No count of the page's tab stops: one Tab, and focus lands on the
    // FAQ's link.
    await page.locator('section#faq').evaluate(faq => {
      const before = document.createElement('a')
      before.href = '#faq'
      before.textContent = 'before'
      before.id = 'before-link'
      const spacer = document.createElement('div')
      spacer.style.height = '2000px'
      // The section before the FAQ, not its sibling: the FAQ's stylesheet link sits between them.
      document.querySelector('section#privacy')!.append(before, spacer)
      const link = document.createElement('a')
      link.href = '#faq'
      link.textContent = 'inside'
      link.id = 'inside-link'
      faq.prepend(link)
    })
    await page.locator('#before-link').focus()
    await expect(page.locator('section#faq')).not.toHaveAttribute('data-entered')
    await page.keyboard.press('Tab')
    await expect(page.locator('#inside-link')).toBeFocused()
    const faq = page.locator('section#faq')
    await expect(faq).toHaveAttribute('data-entered', 'focus')
    const shown = await children(page, 'section#faq')
    expect(shown.map(c => [c.opacity, c.rise, c.duration])).toEqual(shown.map(() => ['1', 0, '0s']))
    // Only the title block's caret blinks, an ambient loop (TitleBlock.astro); nothing enters by animation.
    expect(await faq.evaluate(el => el.getAnimations({ subtree: true }).map(a => (a instanceof CSSAnimation ? a.animationName : a.id)))).toEqual(['blink'])
  })
})

test.describe('on a window 2800 px tall', () => {
  test.use({ viewport: { width: 1440, height: 2800 } })

  test('no section shows, then hides: the waiting state is there before the first paint', async ({ page }) => {
    // Every frame from the first, each section child that was ever drawn opaque and later transparent.
    await page.addInitScript(() => {
      const seen = new Set<Element>()
      const hid: string[] = []
      const sample = () => {
        for (const el of document.querySelectorAll('main section:not(#top) > :not(script, style)')) {
          const opacity = getComputedStyle(el).opacity
          if (opacity === '1') seen.add(el)
          else if (opacity === '0' && seen.has(el)) hid.push(el.closest('section')?.id ?? '?')
        }
        document.documentElement.dataset['hid'] = hid.join(' ')
        if (performance.now() < 3000) requestAnimationFrame(sample)
      }
      requestAnimationFrame(sample)
    })
    // The page's scripts arrive late, as on a slow link, so the page paints before they run.
    await page.route('**/_astro/*.js', async route => {
      await new Promise(resolve => setTimeout(resolve, 400))
      await route.continue()
    })
    await page.goto('/')
    // The sections in the 2800 px window have entered: the anatomy, the demo and the top of the Cockpit features (row
    // 166, at 2656 px, Page-1440-a).
    await expect(page.locator('section#anatomy')).toHaveAttribute('data-entered', 'view')
    await expect(page.locator('section#demo')).toHaveAttribute('data-entered', 'view')
    await expect(page.locator('section#cockpit')).toHaveAttribute('data-entered', 'view')
    await page.waitForTimeout(500)
    expect(await page.locator('html').getAttribute('data-hid')).toBe('')
  })
})

// Fix wave item 9: the waiting state comes from the inline head script, so a page whose module never runs (blocked,
// failed to load, thrown) must still show its sections. A CSS fail-safe shows them after --enter-fail-safe unless the
// module has armed the enters first.
test.describe('when the page module never runs', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('every section shows anyway', async ({ page }) => {
    await page.route('**/_astro/*.js', route => route.abort())
    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('data-js', '')
    await expect
      .poll(async () => (await children(page, 'main section:not(#top)')).filter(c => c.opacity !== '1' || c.rise !== 0).length, { timeout: 10_000 })
      .toBe(0)
  })

  // Residual round: the frames and stills that wait for a section's enter show too, under either motion setting.
  for (const motion of ['no-preference', 'reduce'] as const) {
    test(`every frame and still shows too, under ${motion}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: motion })
      await page.route('**/_astro/*.js', route => route.abort())
      await page.goto('/')
      const drawn = () =>
        page.evaluate(m => {
          const terminal = document.querySelector('[data-terminal]')!
          const frame = document.querySelector('#status-line .frame')!
          return {
            terminal: getComputedStyle(terminal).outlineColor !== 'rgba(0, 0, 0, 0)' && getComputedStyle(terminal, '::after').opacity === '1',
            tile:
              getComputedStyle(frame).outlineColor !== 'rgba(0, 0, 0, 0)' && getComputedStyle(document.querySelector('#status-line .corners')!).opacity === '1',
            // Pinned under no-preference, the later stills wait for the scroll that brings them; under reduce all three show.
            stills: [...document.querySelectorAll('#ghost [data-art]')].map(el => getComputedStyle(el).opacity).slice(0, m === 'reduce' ? 3 : 1)
          }
        }, motion)
      await expect.poll(drawn, { timeout: 10_000 }).toEqual({ terminal: true, tile: true, stills: motion === 'reduce' ? ['1', '1', '1'] : ['1'] })
    })
  }

  test('a module that arrives after the fail-safe leaves the sections shown', async ({ page }) => {
    await page.route('**/_astro/index.astro_astro_type_script_*.js', async route => {
      await new Promise(resolve => setTimeout(resolve, 4000))
      await route.continue()
    })
    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('data-sections', 'armed', { timeout: 10_000 })
    expect((await children(page, 'section#demo')).map(c => c.opacity)).toEqual((await children(page, 'section#demo')).map(() => '1'))
    await expect(page.locator('section#demo')).toHaveAttribute('data-entered', 'focus')
  })

  test('under reduce, a module that arrives after the fail-safe leaves the stills and frames shown', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.route('**/_astro/index.astro_astro_type_script_*.js', async route => {
      await new Promise(resolve => setTimeout(resolve, 4000))
      await route.continue()
    })
    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('data-sections', 'armed', { timeout: 10_000 })
    await expect(page.locator('section#ghost')).toHaveAttribute('data-entered', 'focus')
    expect(await page.locator('#ghost [data-art]').evaluateAll(list => list.map(el => getComputedStyle(el).opacity))).toEqual(['1', '1', '1'])
  })
  test('armed in time, the fail-safe never fires: a section below the fold still waits for its enter', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('data-sections', 'armed')
    const failSafes = await page.evaluate(() => document.getAnimations().filter(a => a instanceof CSSAnimation && a.animationName.endsWith('fail-safe')).length)
    expect(failSafes).toBe(0)
    expect((await children(page, 'section#demo')).map(c => c.opacity)).toEqual((await children(page, 'section#demo')).map(() => '0'))
  })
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
    await expect(page.locator('section#demo')).toHaveAttribute('data-entered', 'view')
    await expectEntering(page, 'section#demo')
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

  test("a label with a 390 form decodes that form alone (compatibility's count)", async ({ page }) => {
    const { count } = words.compatibility
    if (typeof count === 'string') throw new Error('the compatibility count has a 390 form')
    const rows = words.compatibility.rows.length
    const label = `${words.titleBlock.file} 07 · ${words.compatibility.name} · ${count.short.replace('{count}', String(rows))}`
    // Every text the aria-hidden clone shows, from before the page loads, kept on <html> as an attribute.
    await page.addInitScript(() => {
      new MutationObserver(() => {
        const clone = document.querySelector('section#compatibility [data-decode-clone]')
        if (!clone) return
        const root = document.documentElement
        root.dataset['seen'] = `${root.dataset['seen'] ?? ''}${clone.textContent ?? ''}\n`
      }).observe(document, { childList: true, characterData: true, subtree: true })
    })
    await page.goto('/')
    await lengthen(page)
    await scrollTo(page, (await pageTop(page, 'section#compatibility')) - 200)
    await expect(page.locator('section#compatibility')).toHaveAttribute('data-entered', 'view')
    await expect(page.locator('section#compatibility [data-decode-clone]')).toHaveCount(0)
    const seen = (await page.locator('html').getAttribute('data-seen'))?.split('\n').filter(Boolean)
    if (!seen) throw new Error('the clone never showed')
    // The first and last frames are the 390 label; every frame is its length, never the two forms joined.
    expect([seen[0], seen.at(-1)]).toEqual([label, label])
    for (const frame of seen) expect(frame).toHaveLength(label.length)
  })
})
