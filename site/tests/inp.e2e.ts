// INP, held by the real interactions PR 1 ships, on a CPU slowed 4x (the budget's mid-range phone): the slowest event
// the browser times (Event Timing, every entry of 16 ms or more) must stay under 200 ms, the "good" INP threshold.
import { expect, test, type Page } from '@playwright/test'

import { words } from '../src/content/words'

const INP_BUDGET_MS = 200
const CPU_SLOWDOWN = 4
// A frame is presented on time when the next animation frame comes within this long (three 60 Hz frames).
const PRESENTED_MS = 50
const PRESENTED_RUN = 5
// The longest frames may stay late after `load`: the software raster below takes about 300 ms on this host, so 1 s
// leaves room for a slower CI host, and a page that itself holds the main thread past it fails rather than waits.
const SETTLE_MS = 1000

interface Timed {
  name: string
  duration: number
}

declare global {
  interface Window {
    timedEvents: Timed[]
  }
}

/**
 * Slows the CPU, starts timing events before any page script runs, opens `path`, and waits until frames are presented
 * on time again. Traced on this host: for about 300 ms after load the renderer's main thread is idle while the GPU
 * process rasterises the first frames in software (headless Chrome has no GPU: RasterDecoderImpl::DoEndRasterCHROMIUM
 * and Dawn worker tasks of 40 to 90 ms each), so an event then waits for a frame the page is not drawing. The wait ends
 * SETTLE_MS after load: frames still late then fail the test, naming the wait, so a long task the page runs after load
 * is never absorbed. The page's load work itself (the head and module scripts) is measured by Lighthouse's TBT.
 */
async function open(page: Page, path: string): Promise<void> {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_SLOWDOWN })
  await page.addInitScript(() => {
    window.timedEvents = []
    new PerformanceObserver(list => {
      for (const e of list.getEntries()) window.timedEvents.push({ name: e.name, duration: e.duration })
    }).observe({ type: 'event', durationThreshold: 16, buffered: true } as PerformanceObserverInit)
  })
  await page.goto(path)
  const late = await page.evaluate(
    ({ gap, run, settle }) =>
      new Promise<number | null>(done => {
        const deadline = (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming).loadEventEnd + settle
        let last = performance.now()
        let onTime = 0
        const frame = (now: number) => {
          onTime = now - last < gap ? onTime + 1 : 0
          last = now
          if (onTime >= run) done(null)
          else if (now > deadline) done(now - deadline + settle)
          else requestAnimationFrame(frame)
        }
        requestAnimationFrame(frame)
      }),
    { gap: PRESENTED_MS, run: PRESENTED_RUN, settle: SETTLE_MS }
  )
  if (late !== null) throw new Error(`${path}: frames were still late ${Math.round(late)} ms after load, past the ${SETTLE_MS} ms the wait allows`)
}

/** The slowest timed event so far, read after two frames so the last interaction's entry has been reported. */
async function slowest(page: Page): Promise<number> {
  const events = await page.evaluate(
    () => new Promise<Timed[]>(done => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => done(window.timedEvents), 50))))
  )
  const worst = Math.max(0, ...events.map(e => e.duration))
  test.info().annotations.push({ type: 'slowest event', description: `${worst} ms over ${events.length} timed events` })
  return worst
}

test.describe('at 1440', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('the landing page answers the nav frame, the copy button, the motion switch and the footer light within 200 ms', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await open(page, '/')
    const nav = page.getByRole('navigation', { name: words.nav.label, exact: true })
    for (const link of words.nav.links)
      await nav
        .getByRole('link', { name: `${link.n} ${link.label}`, exact: true })
        .first()
        .hover()
    await nav.getByRole('link', { name: words.nav.home }).focus()
    for (let i = 0; i < 4; i++) await page.keyboard.press('Tab')
    await page.locator('[data-copy]').first().click()
    const motion = page.locator('[data-motion-switch]')
    await motion.click()
    await motion.click()
    const mark = page.getByRole('contentinfo').locator('[data-wordmark]')
    await mark.scrollIntoViewIfNeeded()
    const box = await mark.boundingBox()
    if (!box) throw new Error('the footer has no wordmark box')
    for (let i = 0; i <= 10; i++) await page.mouse.move(box.x + (box.width * i) / 10, box.y + box.height / 2)
    expect(await slowest(page)).toBeLessThan(INP_BUDGET_MS)
  })

  test('the wait for frames fails when the page holds the main thread after load', async ({ page }) => {
    await page.addInitScript(() =>
      addEventListener('load', () =>
        setTimeout(() => {
          const end = performance.now() + 1500
          while (performance.now() < end);
        })
      )
    )
    await expect(open(page, '/404.html')).rejects.toThrow(`past the ${SETTLE_MS} ms the wait allows`)
  })

  test('the 404 moves its search frame under the pointer within 200 ms', async ({ page }) => {
    await open(page, '/404.html')
    const stage = await page.locator('[data-search-stage]').boundingBox()
    if (!stage) throw new Error('the 404 has no search stage')
    for (let i = 0; i <= 10; i++) await page.mouse.move(stage.x + (stage.width * i) / 10, stage.y + (stage.height * i) / 10)
    expect(await slowest(page)).toBeLessThan(INP_BUDGET_MS)
  })
})

test.describe('at 390', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('the menu sheet opens and closes within 200 ms', async ({ page }) => {
    await open(page, '/')
    await page.getByRole('button', { name: words.nav.menu.open }).click()
    const sheet = page.getByRole('dialog', { name: words.nav.menu.title })
    await expect(sheet).toBeVisible()
    await sheet.getByRole('button', { name: words.nav.menu.close }).click()
    await expect(sheet).toBeHidden()
    expect(await slowest(page)).toBeLessThan(INP_BUDGET_MS)
  })
})
