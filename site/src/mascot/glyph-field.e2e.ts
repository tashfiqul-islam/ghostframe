import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, test, type Page } from '@playwright/test'

import field from './field.json' with { type: 'json' }
import type { drawField } from './glyph-field'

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

/** The built glyph-field module's path on the site: the page imports it as the hero will (plan Task 7). */
function builtModule(): string {
  const built = readdirSync(fileURLToPath(new URL('../../dist/_astro', import.meta.url))).filter(name => /^glyph-field\.[\w-]+\.js$/.test(name))
  expect(built).toHaveLength(1)
  return `/_astro/${built[0]}`
}

/** Opens / with a canvas for each of `names` (`canvas[data-probe=name]`) at the top of the hero section. */
async function openWithCanvases(page: Page, names: string[]): Promise<void> {
  await page.route(
    url => url.pathname === '/',
    async route => {
      const response = await route.fetch()
      const canvases = names.map(name => `<canvas data-field data-probe="${name}"></canvas>`).join('')
      await route.fulfill({ response, body: (await response.text()).replace(/<section id="top"[^>]*>/, `$&${canvases}`) })
    }
  )
  await page.goto('/')
}

/**
 * Calls drawField from the built module on one probe canvas, in the page. Resolves with 'painted', the error's
 * message, or 'pending' when the call has not settled in 3 s (a hang).
 */
const drawProbe = (page: Page, name: string) =>
  page.evaluate(
    async ([url, f, probe]) => {
      const painter: unknown = await import(url)
      // oxlint-disable-next-line unicorn/consistent-function-scoping -- page.evaluate sends only this callback's source to the page.
      const isPainter = (m: unknown): m is { drawField: typeof drawField } => typeof m === 'object' && m !== null && 'drawField' in m
      if (!isPainter(painter)) throw new Error(`${url} exports no drawField`)
      const canvas = document.querySelector<HTMLCanvasElement>(`canvas[data-probe="${probe}"]`)
      if (!canvas) throw new Error(`no probe canvas ${probe}`)
      const settled = painter.drawField(f, [canvas]).then(
        () => 'painted',
        (error: unknown) => (error instanceof Error ? error.message : String(error))
      )
      return Promise.race([settled, new Promise<string>(done => setTimeout(() => done('pending'), 3000))])
    },
    [builtModule(), field, name] as const
  )

test('the hero and footer fields share one worker', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text())
  })
  let workers = 0
  page.on('worker', () => workers++)
  // Until the hero lands (plan Task 7), the test adds the hero's canvas and, at load, calls drawField from the built
  // module as the hero will; the footer then paints its own field lazily, through the same module.
  await openWithCanvases(page, ['hero'])
  expect(await drawProbe(page, 'hero')).toBe('painted')
  await expect(page.locator('canvas[data-probe="hero"]')).toHaveAttribute('data-field-ready', '1')
  await page.getByRole('contentinfo').scrollIntoViewIfNeeded()
  await expect(footerField(page)).toHaveAttribute('data-field-ready', '1')
  expect(workers).toBe(1)
  expect(errors).toEqual([])
})

test('after the worker fails to run, a later drawField fails at once instead of waiting forever', async ({ page }) => {
  // A worker script that throws as it starts: the worker's error event, as a broken deploy would raise it.
  await page.route('**/glyph-field-worker-*.js', route => route.fulfill({ contentType: 'text/javascript', body: 'throw new Error("no painter")' }))
  await openWithCanvases(page, ['first', 'second'])
  expect(await drawProbe(page, 'first')).toContain(`the glyph field's worker did not run`)
  expect(await drawProbe(page, 'second')).toContain(`the glyph field's worker did not run`)
})

test('a token read that fails leaves the canvas its own, so it is not lost to the worker', async ({ page }) => {
  // Without --type-field the field's face cannot be named: the read throws.
  await page.route(
    url => url.pathname.endsWith('.css'),
    async route => {
      const response = await route.fetch()
      await route.fulfill({ response, body: (await response.text()).replace('--type-field:', '--type-field-gone:') })
    }
  )
  await openWithCanvases(page, ['probe'])
  expect(await drawProbe(page, 'probe')).toBe('tokens.css has no --type-field')
  // A canvas handed to a worker refuses a context of its own (InvalidStateError); one kept by the page gives one.
  expect(await page.locator('canvas[data-probe="probe"]').evaluate((canvas: HTMLCanvasElement) => canvas.getContext('2d') !== null)).toBe(true)
})

test.describe('the glyph field waits only for its own font', () => {
  test('paints when the local fallback face is unavailable on the machine (no Courier New, as on Linux)', async ({ page }) => {
    let rewritten = false
    await page.route(
      url => url.pathname.endsWith('.css'),
      async route => {
        const response = await route.fetch()
        const original = await response.text()
        const css = original.replace(/local\(Courier New\),\s*local\(CourierNewPSMT\)/, 'local(No Such Face Anywhere)')
        rewritten ||= css !== original
        await route.fulfill({ response, body: css })
      }
    )
    expect(await paintFooterField(page)).toEqual([])
    // The rewrite took: a page whose CSS no longer names Courier New is what this test stands for.
    expect(rewritten).toBe(true)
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
    let rewritten = false
    await page.route(
      url => url.pathname.endsWith('.css'),
      async route => {
        const response = await route.fetch()
        const original = await response.text()
        const css = original.replace('--type-field:13.333px', '--type-field:no-size')
        rewritten ||= css !== original
        await route.fulfill({ response, body: css })
      }
    )
    const error = page.waitForEvent('pageerror')
    await page.goto('/')
    await page.getByRole('contentinfo').scrollIntoViewIfNeeded()
    expect((await error).message).toContain(`SyntaxError: Could not resolve '500 no-size "JetBrains Mono"' as a font`)
    await expect(footerField(page)).not.toHaveAttribute('data-field-ready')
    expect(rewritten).toBe(true)
  })
})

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
  const canvas = page.getByRole('contentinfo').locator('canvas[data-field]')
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

  test('paints the field without a main-thread task over 50 ms, on a CPU slowed 4x', async ({ page }) => {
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
