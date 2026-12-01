import { AxeBuilder } from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

// The boot curtain (HANDOFF 10.1; PR 3 rulings 14 to 18): once per session, over the hero stage's art only, gone by
// 2400 ms, ended by the first key, click, wheel or touch, and never under reduced motion, with motion off, with storage
// blocked, without JavaScript, or on any page but the landing page.

const curtain = (page: Page) => page.locator('[data-boot-curtain]')

test.use({ viewport: { width: 1440, height: 900 } })

/** Records each layout shift, each LCP entry (whether its element sits inside the curtain) and, on the curtain's own
 * clock, when its boot-gone ended (document timeline time less that animation's start time) and whether the node was
 * gone in the task after, from before the page's first script. */
const record = () => {
  const log = { shifts: [] as number[], lcp: [] as { tag: string; inCurtain: boolean }[], goneAt: -1, removed: false }
  Object.assign(window, { bootLog: log })
  new PerformanceObserver(list => {
    for (const entry of list.getEntries()) log.shifts.push(Number(Reflect.get(entry, 'value')))
  }).observe({ type: 'layout-shift', buffered: true })
  new PerformanceObserver(list => {
    for (const entry of list.getEntries())
      if (entry instanceof LargestContentfulPaint)
        log.lcp.push({ tag: entry.element?.tagName ?? '(none)', inCurtain: entry.element?.closest('[data-boot-curtain]') != null })
  }).observe({ type: 'largest-contentful-paint', buffered: true })
  // Window capture runs before the curtain's own listener, so its animations are still there to read.
  addEventListener(
    'animationend',
    event => {
      const node = document.querySelector('[data-boot-curtain]')
      if (!node || !(event instanceof AnimationEvent) || event.target !== node || !event.animationName.endsWith('boot-gone')) return
      const gone = node.getAnimations().find(a => a instanceof CSSAnimation && a.animationName.endsWith('boot-gone'))
      const now = document.timeline.currentTime
      if (typeof gone?.startTime === 'number' && typeof now === 'number') log.goneAt = now - gone.startTime
      setTimeout(() => (log.removed = document.querySelector('[data-boot-curtain]') === null))
    },
    true
  )
}

type BootLog = { shifts: number[]; lcp: { tag: string; inCurtain: boolean }[]; goneAt: number; removed: boolean }
const bootLog = (page: Page) => page.evaluate((): BootLog => Reflect.get(window, 'bootLog'))

/** Waits two frames in the page, so a style change has been applied and its animation events have fired. */
const twoFrames = (page: Page) => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))

/** Opens / with the curtain playing, then acts: true when the curtain was gone by the time the input event reached
 * a listener of the page's added after the curtain's own, in the same dispatch, so it ended at once. */
async function endsAtOnce(page: Page, type: string, act: () => Promise<unknown>): Promise<boolean> {
  await page.goto('/')
  await expect(curtain(page)).toBeAttached()
  await page.evaluate(input => {
    addEventListener(input, () => Object.assign(window, { goneAtInput: document.querySelector('[data-boot-curtain]') === null }), { once: true })
  }, type)
  await act()
  await expect.poll(() => page.evaluate(() => Reflect.has(window, 'goneAtInput'))).toBe(true)
  return page.evaluate(() => Reflect.get(window, 'goneAtInput') === true)
}

test.describe('the boot curtain', () => {
  test('a first view plays over the stage only', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('data-boot', '')
    await expect(curtain(page)).toBeVisible()
    const [box, stage] = await Promise.all([curtain(page).boundingBox(), page.locator('[data-hero]').boundingBox()])
    if (!box || !stage) throw new Error('the curtain or the hero has no box')
    expect(box.x).toBeGreaterThanOrEqual(stage.x)
    expect(box.y).toBeGreaterThanOrEqual(stage.y)
    expect(box.x + box.width).toBeLessThanOrEqual(stage.x + stage.width + 0.5)
    expect(box.y + box.height).toBeLessThanOrEqual(stage.y + stage.height + 0.5)
    // The headline stays the page's own, over the curtain (ruling 14).
    const onTop = await page.evaluate(() => {
      const h1 = document.querySelector('h1')
      if (!h1) throw new Error('no h1')
      const r = h1.getBoundingClientRect()
      return h1.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
    })
    expect(onTop).toBe(true)
  })

  test('it is gone by 2400 ms, with no layout shift', async ({ page }) => {
    await page.addInitScript(record)
    await page.goto('/')
    await expect(curtain(page)).toHaveCount(0, { timeout: 4000 })
    const log = await bootLog(page)
    // Its boot-gone ends 2400 ms into its own clock (the frame that crosses it, so within a few frames after), and the
    // node is gone in the same dispatch.
    expect(log.goneAt).toBeGreaterThanOrEqual(2400)
    expect(log.goneAt).toBeLessThan(2400 + 100)
    expect(log.removed).toBe(true)
    expect(log.shifts.reduce((sum, value) => sum + value, 0)).toBe(0)
  })

  test('any key ends it at once and still works: Tab removes it and focuses the skip link', async ({ page }) => {
    expect(await endsAtOnce(page, 'keydown', () => page.keyboard.press('Tab'))).toBe(true)
    await expect(page.locator('a.skip')).toBeFocused()
  })

  test('a click ends it at once', async ({ page }) => {
    expect(await endsAtOnce(page, 'pointerdown', () => page.mouse.click(40, 600))).toBe(true)
  })

  test('a wheel ends it at once', async ({ page }) => {
    expect(await endsAtOnce(page, 'wheel', async () => (await page.mouse.move(40, 600), page.mouse.wheel(0, 40)))).toBe(true)
  })

  test.describe('on a touch screen', () => {
    test.use({ hasTouch: true })
    test('a touch ends it at once', async ({ page }) => {
      expect(await endsAtOnce(page, 'touchstart', () => page.touchscreen.tap(40, 600))).toBe(true)
    })
  })

  test('a reload in the session never shows it', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('data-boot', '')
    await page.addInitScript(() => {
      document.addEventListener('DOMContentLoaded', () => {
        const node = document.querySelector('[data-boot-curtain]')
        Object.assign(window, { curtainAtLoad: node ? getComputedStyle(node).display : '(none)' })
      })
    })
    await page.reload()
    expect(await page.evaluate(() => Reflect.get(window, 'curtainAtLoad'))).toBe('none')
    await expect(page.locator('html')).not.toHaveAttribute('data-boot')
  })

  const never: [string, (page: Page) => Promise<unknown>][] = [
    ['under reduced motion', page => page.emulateMedia({ reducedMotion: 'reduce' })],
    ['with ambient motion off', page => page.addInitScript(() => localStorage.setItem('gf-motion', 'off'))],
    [
      'with storage blocked',
      page =>
        page.addInitScript(() => {
          Object.defineProperty(window, 'sessionStorage', {
            get() {
              throw new DOMException('blocked', 'SecurityError')
            }
          })
        })
    ]
  ]
  for (const [name, set] of never) {
    test(`never ${name}`, async ({ page }) => {
      const errors: string[] = []
      page.on('pageerror', error => errors.push(error.message))
      await set(page)
      await page.goto('/')
      await expect(page.locator('html')).not.toHaveAttribute('data-boot')
      await expect(curtain(page)).toBeHidden()
      expect(errors).toEqual([])
    })
  }

  test.describe('without JavaScript', () => {
    test.use({ javaScriptEnabled: false })
    test('never without JavaScript', async ({ page }) => {
      await page.goto('/')
      await expect(curtain(page)).toBeHidden()
    })
  })

  for (const path of ['/releases/', '/404.html']) {
    test(`never on ${path}`, async ({ page }) => {
      await page.goto(path)
      await expect(page.locator('html')).not.toHaveAttribute('data-boot-page')
      await expect(page.locator('html')).not.toHaveAttribute('data-boot')
      await expect(curtain(page)).toHaveCount(0)
    })
  }

  test('the curtain adds no LCP candidate: the last is the h1', async ({ page }) => {
    await page.addInitScript(record)
    await page.goto('/')
    await expect(curtain(page)).toHaveCount(0, { timeout: 4000 })
    const { lcp } = await bootLog(page)
    expect(lcp.length).toBeGreaterThan(0)
    expect(lcp.filter(entry => entry.inCurtain)).toEqual([])
    expect(lcp.at(-1)?.tag).toBe('H1')
  })

  test('if its node is never removed, nothing of it stays visible after boot-gone', async ({ page }) => {
    // The curtain's script never hears its boot-gone end, as if the module had failed.
    await page.addInitScript(() => {
      addEventListener(
        'animationend',
        event => {
          if (!(event instanceof AnimationEvent) || !event.animationName.endsWith('boot-gone')) return
          event.stopImmediatePropagation()
          Object.assign(window, { goneEnded: true })
        },
        true
      )
    })
    await page.goto('/')
    await expect.poll(() => page.evaluate(() => Reflect.has(window, 'goneEnded')), { timeout: 4000 }).toBe(true)
    const visible = await page.evaluate(() =>
      [...document.querySelectorAll('[data-boot-curtain], [data-boot-curtain] *')]
        .filter(el => getComputedStyle(el).visibility === 'visible')
        .map(el => el.className)
    )
    expect(visible).toEqual([])
  })

  test.describe('across --bp-narrow (1023 px)', () => {
    test('a first view below it arms nothing: widened later without input, no curtain plays and gf-boot stays unspent', async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 })
      await page.goto('/')
      await expect(page.locator('html')).not.toHaveAttribute('data-boot')
      await expect(curtain(page)).toBeHidden()
      await page.setViewportSize({ width: 1440, height: 900 })
      await twoFrames(page)
      const after = await page.evaluate(() => {
        const node = document.querySelector('[data-boot-curtain]')
        return { display: node ? getComputedStyle(node).display : '(none)', running: node?.getAnimations({ subtree: true }).length ?? 0 }
      })
      expect(after).toEqual({ display: 'none', running: 0 })
      // Unspent: it never showed, so the next wide view in the session is the first.
      expect(await page.evaluate(() => sessionStorage.getItem('gf-boot'))).toBeNull()
      await page.reload()
      await expect(page.locator('html')).toHaveAttribute('data-boot', '')
    })

    test('narrowed mid-curtain, it ends for good: widened again, nothing replays', async ({ page }) => {
      await page.goto('/')
      await expect(curtain(page)).toBeVisible()
      await page.setViewportSize({ width: 390, height: 844 })
      await twoFrames(page)
      expect(await page.evaluate(() => document.querySelector('[data-boot-curtain]') === null)).toBe(true)
      await page.setViewportSize({ width: 1440, height: 900 })
      await twoFrames(page)
      await expect(curtain(page)).toHaveCount(0)
    })
  })

  test('axe is clean while it plays', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('data-boot', '')
    // Held mid-play, so the scan runs over the curtain and not over the page after it.
    await page.evaluate(() => {
      for (const animation of document.querySelector('[data-boot-curtain]')?.getAnimations({ subtree: true }) ?? []) animation.pause()
    })
    await expect(curtain(page)).toBeVisible()
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
    expect(violations).toEqual([])
  })
})
