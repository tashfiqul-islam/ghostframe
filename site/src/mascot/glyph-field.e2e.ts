import { createHash } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'

import field from './field.json' with { type: 'json' }

/** The footer's glyph field canvas, which says data-field-ready="1" once painted. */
const footerField = (page: Page) => page.getByRole('contentinfo').locator('canvas[data-field]')

// No Playwright trace: recording one snapshots the page on its main thread, which the long-task count below catches.
test.use({ trace: 'off' })

declare global {
  interface Window {
    longTasks: { type: string; start: number; duration: number; blocking: number; renderStart?: number; styleAndLayoutStart?: number; scripts?: string[] }[]
  }
}

/** Loads the landing page, scrolls the footer into view, and returns every page error raised until the field is ready. */
async function paintFooterField(page: Page): Promise<string[]> {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('/')
  await page.getByRole('contentinfo').scrollIntoViewIfNeeded()
  await expect(footerField(page)).toHaveAttribute('data-field-ready', '1')
  return errors
}

const styleBodies = (html: string) => [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]!)
const sha = (body: string) => `'sha256-${createHash('sha256').update(body).digest('base64')}'`

/**
 * Serves the landing page with `edit` applied to its HTML, where the first viewport's styles (tokens and fonts among
 * them) ship inline (stack.md, render path), and returns whether the edit changed anything. The page keeps its CSP:
 * each edited <style>'s hash in the policy is swapped for the edited body's, as build/headers would write it.
 */
async function editStyles(page: Page, edit: (html: string) => string): Promise<() => boolean> {
  let changed = false
  await page.route(
    url => url.pathname === '/',
    async route => {
      const response = await route.fetch()
      const original = await response.text()
      const html = edit(original)
      changed ||= html !== original
      const [before, after] = [styleBodies(original), styleBodies(html)]
      if (before.length !== after.length) throw new Error('an edit may change a <style> body, not add or remove one')
      const headers = response.headers()
      for (const [i, body] of before.entries()) {
        if (body === after[i]) continue
        const csp = headers['content-security-policy']
        if (!csp?.includes(sha(body))) throw new Error("the page's CSP does not hash the <style> this edit changes")
        headers['content-security-policy'] = csp.replace(sha(body), sha(after[i]!))
      }
      await route.fulfill({ response, headers, body: html })
    }
  )
  return () => changed
}

/** The page errors raised from here on, as they arrive. */
function pageErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  return errors
}

test('the hero and footer fields share one worker', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text())
  })
  let workers = 0
  page.on('worker', () => workers++)
  // The hero paints its two canvases (bloom and sharp) at load; the footer then paints its own field lazily, through the
  // same module and worker.
  await page.goto('/')
  const heroFields = page.locator('#top canvas[data-field]')
  await expect(heroFields).toHaveCount(2)
  await Promise.all((await heroFields.all()).map(canvas => expect(canvas).toHaveAttribute('data-field-ready', '1')))
  await page.getByRole('contentinfo').scrollIntoViewIfNeeded()
  await expect(footerField(page)).toHaveAttribute('data-field-ready', '1')
  expect(workers).toBe(1)
  expect(errors).toEqual([])
})

// The hero's bloom (D-hero: the field blurred 7 px, 1.9x bright, 1.5x saturated, at 55%) is painted blurred by the
// worker. As a CSS filter, the compositor re-blurred the 1120 x 1392 canvas on every frame the scan band drew, and in
// software (Linux CI) the frames after load ran late (inp.e2e.ts, 5 of 10 runs).
test('the hero bloom is blurred once in its canvas, never by a CSS filter', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  const fields = page.locator('#top canvas[data-field]')
  await Promise.all((await fields.all()).map(canvas => expect(canvas).toHaveAttribute('data-field-ready', '1')))
  const styles = await fields.evaluateAll(list =>
    list.map(canvas => [canvas.dataset['field'], getComputedStyle(canvas).filter, getComputedStyle(canvas).opacity])
  )
  expect(styles).toEqual([
    ['bloom', 'none', '0.55'],
    ['sharp', 'none', '1']
  ])
  // Painted blurred: the bloom alone at full opacity, its sharp copy hidden, is not the sharp copy alone.
  const only = async (shown: string) => {
    await page.locator('#top canvas[data-field]').evaluateAll((list, keep) => {
      for (const canvas of list) {
        canvas.style.visibility = canvas.dataset['field'] === keep ? 'visible' : 'hidden'
        canvas.style.opacity = '1'
      }
    }, shown)
    // The field's part of the stage left of the frame, at 1440 (Desktop Chrome's 1280 window draws the stage scaled).
    return page.screenshot({ clip: { x: 100, y: 200, width: 280, height: 300 }, animations: 'disabled' })
  }
  expect((await only('bloom')).equals(await only('sharp'))).toBe(false)
})

test('after the worker fails to run, a later drawField fails at once instead of waiting forever', async ({ page }) => {
  // A worker script that throws as it starts: the worker's error event, as a broken deploy would raise it.
  await page.route('**/glyph-field-worker-*.js', route => route.fulfill({ contentType: 'text/javascript', body: 'throw new Error("no painter")' }))
  const errors = pageErrors(page)
  const failed = `the glyph field's worker did not run`
  // The hero's call at load waits for the worker, and fails when it cannot run.
  await page.goto('/')
  await expect.poll(() => errors.filter(e => e.includes(failed))).toHaveLength(1)
  // The footer's call, later, fails at once with the same error instead of waiting for a worker that never answers.
  await page.getByRole('contentinfo').scrollIntoViewIfNeeded()
  await expect.poll(() => errors.filter(e => e.includes(failed)), { timeout: 3000 }).toHaveLength(2)
  await expect(footerField(page)).not.toHaveAttribute('data-field-ready')
})

test('a token read that fails leaves the canvas its own, so it is not lost to the worker', async ({ page }) => {
  // Without --type-field the field's face cannot be named: the read throws.
  const rewritten = await editStyles(page, html => html.replace('--type-field:', '--type-field-gone:'))
  const errors = pageErrors(page)
  await page.goto('/')
  expect(rewritten()).toBe(true)
  await expect.poll(() => errors).toContain('tokens.css has no --type-field')
  // A canvas handed to a worker refuses a context of its own (InvalidStateError); one kept by the page gives one.
  const kept = await page
    .locator('#top canvas[data-field]')
    .evaluateAll(list => list.map(canvas => canvas instanceof HTMLCanvasElement && canvas.getContext('2d') !== null))
  expect(kept).toEqual([true, true])
})

test.describe('the glyph field waits only for its own font', () => {
  test('paints when the local fallback face is unavailable on the machine (no Courier New, as on Linux)', async ({ page }) => {
    const rewritten = await editStyles(page, html => html.replace(/local\(Courier New\),\s*local\(CourierNewPSMT\)/, 'local(No Such Face Anywhere)'))
    expect(await paintFooterField(page)).toEqual([])
    // The rewrite took: a page whose CSS no longer names Courier New is what this test stands for.
    expect(rewritten()).toBe(true)
  })

  test('paints in the browser fallback face when the JetBrains Mono download fails', async ({ page }) => {
    // page.route sees the dedicated worker's own requests too: the font fetch after the worker starts is the worker's
    // FontFace load, so this fails the download inside the worker, not only the page's.
    const seen: string[] = []
    page.on('worker', () => seen.push('worker'))
    await page.route('**/fonts/jetbrains-mono.woff2', route => {
      seen.push('font aborted')
      return route.abort()
    })
    expect(await paintFooterField(page)).toEqual([])
    expect(seen.indexOf('worker')).toBeGreaterThanOrEqual(0)
    expect(seen.slice(seen.indexOf('worker'))).toContain('font aborted')
  })

  test('raises a font-load failure other than a failed download, instead of painting anyway', async ({ page }) => {
    // A field size the font loader cannot parse makes the load reject with a SyntaxError, not a NetworkError.
    const rewritten = await editStyles(page, html => html.replace('--type-field:13.333px', '--type-field:no-size'))
    const error = page.waitForEvent('pageerror')
    await page.goto('/')
    await page.getByRole('contentinfo').scrollIntoViewIfNeeded()
    expect((await error).message).toContain(`SyntaxError: Could not resolve '500 no-size "JetBrains Mono"' as a font`)
    await expect(footerField(page)).not.toHaveAttribute('data-field-ready')
    expect(rewritten()).toBe(true)
  })
})

/**
 * Leaves the footer field the one thing the page draws, under its own filter and its hero copy's mask: everything else
 * in the body is made invisible. The canvas's box reaches past its hero copy's clip and under the page overlay's
 * scanlines, the footer lights, lattice and vignette, the frame's mascot and the wordmark, and Chrome's GPU raster of
 * those gradients and masks is not byte-stable between two captures: about 1 crop in 20 came back with nearly every
 * pixel 1 or 2 steps off (17 at most, at dpr 2), the field's glyphs unchanged. With the field alone, 160 runs of 160
 * matched. The style goes on through the CSSOM, which the page's CSP allows.
 */
async function fieldAlone(page: Page): Promise<void> {
  await page.evaluate(() => {
    for (const el of document.body.querySelectorAll<HTMLElement | SVGElement>('*'))
      el.style.setProperty('visibility', el.matches('footer canvas[data-field]') ? 'visible' : 'hidden', 'important')
  })
}

/** Paints the footer field, then the handoff renderer's field in its place, and compares the two crops' bytes. */
async function sameAsHandoff(page: Page): Promise<void> {
  await paintFooterField(page)
  // The field reaches up under the sections above the footer, whose content rises in as they enter: both crops are
  // taken once every section over it has entered and nothing is still moving.
  await expect
    .poll(() =>
      page.evaluate(() => {
        const area = document.querySelector('footer canvas[data-field]')?.getBoundingClientRect()
        if (!area) throw new Error('no footer field')
        return [...document.querySelectorAll('main section')]
          .filter(section => {
            const box = section.getBoundingClientRect()
            return box.bottom > area.top && box.top < area.bottom && !section.hasAttribute('data-entered')
          })
          .map(section => section.id)
      })
    )
    .toEqual([])
  await expect.poll(() => page.evaluate(() => document.getAnimations().filter(a => a instanceof CSSTransition && a.playState === 'running').length)).toBe(0)
  // A hidden footer has no role, so the canvas is found by its selector from here on.
  const canvas = page.locator('footer canvas[data-field]')
  await fieldAlone(page)
  const painted = await canvas.screenshot()
  // The reference: docs/design/website/handoff/build/field-render.ts, run on the main thread into a fresh canvas in
  // the same place, with the handoff's own cell, face and colour maths.
  await canvas.evaluate((el, f) => {
    const CELL_W = 8
    const CELL_H = 16
    const dpr = Math.min(2, devicePixelRatio)
    const off = document.createElement('canvas')
    off.width = f.cols * CELL_W * dpr
    off.height = f.rows * CELL_H * dpr
    const c = off.getContext('2d')!
    c.scale(dpr, dpr)
    c.font = '500 13.333px "JetBrains Mono", ui-monospace, monospace'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    const v = atob(f.v)
    let i = 0
    for (let y = 0; y < f.rows; y++) {
      const row = f.chars[y]!
      for (let x = 0; x < f.cols; x++, i++) {
        const ch = row[x]!
        if (ch === ' ') continue
        // The handoff's tint(), inline: warm within about 300 px of the eyes, cold phosphor everywhere else.
        const b = v.charCodeAt(i)
        const warm = 0.2 * Math.exp(-((Math.hypot((x - f.ex) * CELL_W, (y - f.ey) * CELL_H) / 300) ** 2))
        const cold = 1 - Math.min(1, warm * 5)
        const r = Math.trunc(b * (0.97 + warm - 0.17 * cold))
        const g = Math.trunc(b * (0.95 + warm * 0.5 + 0.06 * cold))
        const bl = Math.min(255, Math.trunc(b * (1.07 - warm + 0.03 * cold)))
        c.fillStyle = `rgb(${r},${g},${bl})`
        c.fillText(ch, x * CELL_W + CELL_W / 2, y * CELL_H + CELL_H / 2)
      }
    }
    const fresh = document.createElement('canvas')
    for (const { name, value } of el.attributes) fresh.setAttribute(name, value)
    fresh.width = off.width
    fresh.height = off.height
    fresh.getContext('2d')!.drawImage(off, 0, 0)
    el.replaceWith(fresh)
  }, field)
  await fieldAlone(page)
  const reference = await canvas.screenshot()
  expect(Buffer.compare(painted, reference), 'the footer field crop differs from the handoff renderer').toBe(0)
}

for (const deviceScaleFactor of [1, 2])
  test.describe(`at 1440, dpr ${deviceScaleFactor}`, () => {
    test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor })

    test('paints the field pixel for pixel as the handoff renderer does', async ({ page }) => sameAsHandoff(page))
  })

test.describe('at 1440', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  // @timing: run alone, after the other browser tests (playwright.config.ts).
  test('paints the field without a main-thread task over 50 ms, on a CPU slowed 4x', { tag: '@timing' }, async ({ page }) => {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
    await page.addInitScript(() => {
      window.longTasks = []
      // Long tasks, and long animation frames that the main thread blocked: a task the page cannot attribute to itself
      // (a worker's teardown) still blocks a frame. A frame that is only late (blockingDuration 0: headless Chrome
      // rasterising the large footer in software at 4x CPU) holds no input back, so it is not counted.
      // A frame's render and style-and-layout starts and its scripts go with it, as evidence for a failure.
      for (const type of ['longtask', 'long-animation-frame'])
        new PerformanceObserver(list => {
          for (const e of list.getEntries()) {
            const frame = e as PerformanceEntry &
              Partial<{ blockingDuration: number; renderStart: number; styleAndLayoutStart: number; scripts: { invoker: string; duration: number }[] }>
            const blocking = frame.blockingDuration ?? e.duration
            if (blocking > 0)
              window.longTasks.push({
                type,
                start: e.startTime,
                duration: e.duration,
                blocking,
                ...(frame.scripts
                  ? {
                      renderStart: frame.renderStart ?? 0,
                      styleAndLayoutStart: frame.styleAndLayoutStart ?? 0,
                      scripts: frame.scripts.map(s => `${s.invoker} ${Math.round(s.duration)} ms`)
                    }
                  : {})
              })
          }
        }).observe({ type, buffered: true })
    })
    // The worker must outlive its paint: terminate() puts a teardown task on the main thread (traced at 227 to 293 ms
    // with tracing on; under this test often under 50 ms, so the observers alone catch it only some of the time).
    let terminated = false
    page.on('worker', worker => worker.on('close', () => (terminated = true)))
    // The footer starts far below the window, so the field paints only once the test scrolls to it.
    await page.route(
      url => url.pathname === '/',
      async route => {
        const response = await route.fetch()
        await route.fulfill({ response, body: (await response.text()).replace(/<main id="main"[^>]*>/, `$&${'<br>'.repeat(300)}`) })
      }
    )
    await page.goto('/')
    await page.waitForLoadState('networkidle')
    await expect(footerField(page)).not.toHaveAttribute('data-field-ready')
    // From here on the page only paints the field. The main thread's task time against its CPU time over the window
    // tells page work from a thread the host did not run (CI renders in software, which competes for the CPU).
    await cdp.send('Performance.enable')
    const mainThread = async () => {
      const { metrics } = await cdp.send('Performance.getMetrics')
      const metric = (name: string) => metrics.find(m => m.name === name)?.value ?? Number.NaN
      return { task: metric('TaskDuration') * 1000, cpu: metric('ThreadTime') * 1000 }
    }
    const before = await mainThread()
    const from = await page.evaluate(() => performance.now())
    await page.getByRole('contentinfo').scrollIntoViewIfNeeded()
    await expect(footerField(page)).toHaveAttribute('data-field-ready', '1')
    // The window stays open 1 s past the paint: the work that follows it (a worker's teardown, traced at 230 to 290 ms
    // on the main thread when the page terminated it) counts too.
    const tasks = await page.evaluate(
      at => new Promise<typeof window.longTasks>(done => setTimeout(() => done(window.longTasks.filter(t => t.start >= at)), 1000)),
      from
    )
    const after = await mainThread()
    const thread = `over the window the main thread ran tasks for ${Math.round(after.task - before.task)} ms on ${Math.round(after.cpu - before.cpu)} ms of CPU`
    expect(tasks, `long frames and tasks after ${Math.round(from)} ms (times are ms after navigation); ${thread}`).toEqual([])
    expect(terminated, 'the glyph field worker was terminated after painting').toBe(false)
  })
})
