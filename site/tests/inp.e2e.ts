// INP, held by the real interactions PR 1 ships, on a CPU slowed 4x (the budget's mid-range phone): the slowest event
// the browser times (Event Timing, every entry of 16 ms or more) must stay under 200 ms, the "good" INP threshold.
import { expect, test, type Page } from '@playwright/test'

import { words } from '../src/content/words'

// No Playwright trace here: recording one snapshots the page for every action, main-thread work these timings would
// count (20 runs with it on failed on input delays of 179 and 182 ms; the worst failure without it, 91 ms). A
// failure's message carries the evidence instead (slowest()).
test.use({ trace: 'off' })

const INP_BUDGET_MS = 200
const CPU_SLOWDOWN = 4
// A frame is presented on time when the next animation frame comes within this long (three 60 Hz frames).
const PRESENTED_MS = 50
const PRESENTED_RUN = 5
// The longest frames may stay late after `load`: the software raster below takes about 300 ms on this host, so 1 s
// leaves room for a slower CI host, and a page that itself holds the main thread past it fails rather than waits.
const SETTLE_MS = 1000

// The slowest interactions a failure lists, each with its events and the long animation frames it overlaps.
const EVIDENCE_EVENTS = 5

interface Timed {
  name: string
  target: string
  start: number
  duration: number
  /** processingStart - startTime */
  delay: number
  /** processingEnd - processingStart */
  processing: number
  /** startTime + duration - processingEnd */
  presentation: number
}

interface Frame {
  start: number
  duration: number
  blocking: number
  renderStart: number
  styleAndLayoutStart: number
  scripts: string[]
}

/** A long-animation-frame entry, which TypeScript's DOM types do not declare yet. */
interface LongFrameTiming extends PerformanceEntry {
  blockingDuration: number
  renderStart: number
  styleAndLayoutStart: number
  scripts: { invoker: string; duration: number }[]
}

declare global {
  interface Window {
    timedEvents: Timed[]
    longFrames: Frame[]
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
    window.longFrames = []
    // An element as a short selector: its tag, id and classes.
    const name = (node: Node | null) =>
      node instanceof Element
        ? `${node.tagName.toLowerCase()}${node.id ? `#${node.id}` : ''}${[...node.classList].map(c => `.${c}`).join('')}`
        : (node?.nodeName ?? 'no target')
    new PerformanceObserver(list => {
      for (const e of list.getEntries() as PerformanceEventTiming[])
        window.timedEvents.push({
          name: e.name,
          target: name(e.target),
          start: e.startTime,
          duration: e.duration,
          delay: e.processingStart - e.startTime,
          processing: e.processingEnd - e.processingStart,
          presentation: e.startTime + e.duration - e.processingEnd
        })
    }).observe({ type: 'event', durationThreshold: 16, buffered: true } as PerformanceObserverInit)
    new PerformanceObserver(list => {
      for (const e of list.getEntries() as LongFrameTiming[])
        window.longFrames.push({
          start: e.startTime,
          duration: e.duration,
          blocking: e.blockingDuration,
          renderStart: e.renderStart,
          styleAndLayoutStart: e.styleAndLayoutStart,
          scripts: e.scripts.map(s => `${s.invoker} ${Math.round(s.duration)} ms`)
        })
    }).observe({ type: 'long-animation-frame', buffered: true })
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

const ms = (n: number) => `${Math.round(n)}`

/**
 * The slowest timed event so far, read after two frames so the last interaction's entry has been reported, and the
 * evidence a failure prints: the slowest few interactions, each event split into input delay, processing and
 * presentation delay, with the long animation frames the interaction overlaps.
 */
async function slowest(page: Page): Promise<{ worst: number; evidence: string }> {
  const { events, frames } = await page.evaluate(
    () =>
      new Promise<{ events: Timed[]; frames: Frame[] }>(done =>
        requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => done({ events: window.timedEvents, frames: window.longFrames }), 50)))
      )
  )
  const worst = Math.max(0, ...events.map(e => e.duration))
  test.info().annotations.push({ type: 'slowest event', description: `${worst} ms over ${events.length} timed events` })
  // The events one input dispatches share its start (to the millisecond) and its duration: each group is one input.
  const groups = Map.groupBy(events, e => `${Math.round(e.start)} ${e.duration}`)
  const lines = [...groups.values()]
    .toSorted((a, b) => b[0]!.duration - a[0]!.duration)
    .slice(0, EVIDENCE_EVENTS)
    .flatMap(group => {
      const { start, duration } = group[0]!
      return [
        `at ${ms(start)} ms, ${ms(duration)} ms:`,
        ...group.map(e => `  ${e.name} on ${e.target}: input delay ${ms(e.delay)} + processing ${ms(e.processing)} + presentation ${ms(e.presentation)}`),
        ...frames
          .filter(f => f.start < start + duration && f.start + f.duration > start)
          .map(
            f =>
              `  frame at ${ms(f.start)} ms: ${ms(f.duration)} ms, blocking ${ms(f.blocking)}, render at ${ms(f.renderStart)}, style and layout at ${ms(f.styleAndLayoutStart)}; scripts: ${f.scripts.join(', ') || 'none'}`
          )
      ]
    })
  return { worst, evidence: [`the slowest event took ${worst} ms; the ${EVIDENCE_EVENTS} slowest interactions:`, ...lines].join('\n') }
}

test.describe('at 1440', { tag: '@timing' }, () => {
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
    const { worst, evidence } = await slowest(page)
    expect(worst, evidence).toBeLessThan(INP_BUDGET_MS)
  })

  test('the demo answers a pane tab click within 200 ms', async ({ page }) => {
    await open(page, '/')
    const tabs = page.locator('section#demo').getByRole('tablist', { name: words.demo.paneTabs })
    await tabs.scrollIntoViewIfNeeded()
    for (const tab of ['FILES', 'SOURCES', 'TIMELINE']) await tabs.getByRole('tab', { name: tab }).click()
    const { worst, evidence } = await slowest(page)
    expect(worst, evidence).toBeLessThan(INP_BUDGET_MS)
  })

  test('the status line answers its usage slider within 200 ms', async ({ page }) => {
    await open(page, '/')
    const slider = page.locator('section#status-line').getByRole('slider', { name: words.statusLine.sliderName, exact: true })
    await slider.scrollIntoViewIfNeeded()
    await slider.focus()
    // Across both thresholds and back, so every colour change runs.
    for (const key of ['PageDown', 'PageDown', 'PageUp', 'PageUp', 'PageUp', 'ArrowRight', 'ArrowLeft']) await page.keyboard.press(key)
    const box = await slider.boundingBox()
    if (!box) throw new Error('the usage slider is not drawn')
    await page.mouse.click(box.x + box.width * 0.3, box.y + box.height / 2)
    await page.mouse.click(box.x + box.width * 0.9, box.y + box.height / 2)
    const { worst, evidence } = await slowest(page)
    expect(worst, evidence).toBeLessThan(INP_BUDGET_MS)
  })

  test('the release notes answer a filter chip press within 200 ms', async ({ page }) => {
    await open(page, '/releases/')
    const chips = page.getByRole('group', { name: words.releaseNotes.filters }).getByRole('button')
    const count = await chips.count()
    for (let i = 1; i < count; i++) await chips.nth(i).click()
    await chips.first().click()
    const { worst, evidence } = await slowest(page)
    expect(worst, evidence).toBeLessThan(INP_BUDGET_MS)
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
    const { worst, evidence } = await slowest(page)
    expect(worst, evidence).toBeLessThan(INP_BUDGET_MS)
  })
})

test.describe('at 390', { tag: '@timing' }, () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('the menu sheet opens and closes within 200 ms', async ({ page }) => {
    await open(page, '/')
    await page.getByRole('button', { name: words.nav.menu.open }).click()
    const sheet = page.getByRole('dialog', { name: words.nav.menu.title })
    await expect(sheet).toBeVisible()
    await sheet.getByRole('button', { name: words.nav.menu.close }).click()
    await expect(sheet).toBeHidden()
    const { worst, evidence } = await slowest(page)
    expect(worst, evidence).toBeLessThan(INP_BUDGET_MS)
  })
})
