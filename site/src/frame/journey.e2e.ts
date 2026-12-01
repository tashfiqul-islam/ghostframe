import { expect, test, type Locator, type Page } from '@playwright/test'
import { words } from '../content/words'

// The journey (GLOSSARY: frame; D-journey; HANDOFF 6.3; plan rulings 9 and 10): from 1024 up, with scroll timelines,
// JavaScript and no-preference, one fixed frame travels down the page by transform alone. It is the lens at the top,
// the terminal's border as the terminal stands in the middle of the window, the context tile's frame as the tile does,
// and the ghost's slot while the ghost section pins: D-journey's 0 / 25 / 60 / 85% of the journey, scroll 0 to the dock
// (0 / 27.6 / 62.4 / 85.1% at 1440 x 900). Then it docks in the slot of the status rail under the ghost, 320 ms
// ease-out. Its corners take the eye state at the tile. Below 1024, without scroll
// timelines and without JavaScript each section keeps its own static frame; under reduced motion those frames crossfade
// in as their sections enter, and nothing runs at load.

// Page-1440-a's gold and state colours: gold #FFC83D, calm #7EC8BE, hot #EC84A0.
const GOLD = 'rgb(255, 200, 61)'
const CALM = 'rgb(126, 200, 190)'
const HOT = 'rgb(236, 132, 160)'
type Box = { x: number; y: number; width: number; height: number }
// The ghost section pins for 900 px of scroll (Motion: mascot to ghost; GhostStages.astro).
const PIN = 900

const journey = (page: Page) => page.locator('[data-journey-frame]')
const terminal = (page: Page) => page.locator('[data-terminal]')
const tileFrame = (page: Page) => page.locator('[data-usage-tile]')
const cells = (page: Page) => page.locator('#ghost [data-still="ghost"] [data-art]')
const railGhost = (page: Page) => page.locator('#ghost [data-status-rail] .row [data-ghost]')
const slider = (page: Page) => page.locator('#status-line').getByRole('slider', { name: words.statusLine.sliderName, exact: true })

/** Runs the steps one after another: each scrolls the one page. */
const inTurn = (steps: (() => Promise<unknown>)[]) => steps.reduce<Promise<unknown>>((done, step) => done.then(step), Promise.resolve())

/** A trace event, as much of one as the scroll test reads. */
type TraceEvent = { name: string; ts: number; dur?: number; tid: number; args?: { data?: { type?: string } } }
const isTraceEvent = (e: unknown): e is TraceEvent => typeof e === 'object' && e !== null && 'name' in e && 'ts' in e && 'tid' in e

/** Waits two frames, so a scroll timeline has drawn the page where it now stands. */
const twoFrames = (page: Page) => page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))))

async function scrollPage(page: Page, y: number): Promise<void> {
  await page.evaluate(to => window.scrollTo(0, to), y)
  await twoFrames(page)
}

/** The box the travelling frame draws: the union of its four hairline edges, as the browser draws them now. */
const frameBox = (page: Page): Promise<Box> =>
  journey(page).evaluate(root => {
    const boxes = [...root.querySelectorAll('[data-edge]')].map(edge => edge.getBoundingClientRect())
    if (boxes.length !== 4) throw new Error(`the journey frame has ${String(boxes.length)} edges, not 4`)
    const x = Math.min(...boxes.map(b => b.left))
    const y = Math.min(...boxes.map(b => b.top))
    return { x, y, width: Math.max(...boxes.map(b => b.right)) - x, height: Math.max(...boxes.map(b => b.bottom)) - y }
  })

const boxOf = async (locator: Locator): Promise<Box> => {
  const box = await locator.boundingBox()
  if (!box) throw new Error('a stop the journey visits is not drawn')
  return box
}

function expectSameBox(actual: Box, expected: Box, what: string): void {
  for (const key of ['x', 'y', 'width', 'height'] as const) expect(Math.abs(actual[key] - expected[key]), `${what}: ${key}`).toBeLessThanOrEqual(1)
}

/**
 * Each corner's outer point, and the widths of the two sides it draws, as the browser draws them: a bracket stands 2 px
 * outside its frame's box and draws 2 px (Frame.astro).
 */
const corners = (root: Locator) =>
  root.evaluate(el =>
    [...el.querySelectorAll(':scope > [data-corner]')].map(corner => {
      const b = corner.getBoundingClientRect()
      const css = getComputedStyle(corner)
      const name = corner.getAttribute('data-corner') ?? ''
      return {
        x: Math.round(name.endsWith('l') ? b.left : b.right),
        y: Math.round(name.startsWith('t') ? b.top : b.bottom),
        sides: [name.startsWith('t') ? css.borderTopWidth : css.borderBottomWidth, name.endsWith('l') ? css.borderLeftWidth : css.borderRightWidth]
      }
    })
  )

function expectCornersAround(drawn: Awaited<ReturnType<typeof corners>>, box: Box, what: string): void {
  const [left, top, right, bottom] = [box.x - 2, box.y - 2, box.x + box.width + 2, box.y + box.height + 2].map(Math.round)
  const at = [
    [left, top],
    [right, top],
    [left, bottom],
    [right, bottom]
  ]
  expect(
    drawn.map(c => c.sides),
    `${what}: the brackets' sides`
  ).toEqual(Array.from({ length: 4 }, () => ['2px', '2px']))
  drawn.forEach((c, i) => {
    expect(Math.abs(c.x - at[i]![0]!), `${what}: corner ${String(i)} x`).toBeLessThanOrEqual(1)
    expect(Math.abs(c.y - at[i]![1]!), `${what}: corner ${String(i)} y`).toBeLessThanOrEqual(1)
  })
}

/**
 * Brings a stop's section in and waits for it to rise into place, then stands the stop in the middle of the window.
 * The wait, here and in stillsTop: a section entered by `view` rises in; one shown at once (`focus`, which section.ts
 * gives every section when its module arrives after the fail-safe, as under load) has nothing to wait for. A
 * transition the scroll retargets is cancelled and its `finished` rejects: it has ended too, so each one is waited for
 * until it settles.
 */
async function centre(page: Page, stop: Locator): Promise<void> {
  await stop.scrollIntoViewIfNeeded()
  const section = page.locator('main section').filter({ has: stop })
  await expect(section).toHaveAttribute('data-entered', /./)
  await section.evaluate(el =>
    Promise.allSettled(
      el
        .getAnimations({ subtree: true })
        .filter(a => a instanceof CSSTransition)
        .map(a => a.finished)
    ).then(() => undefined)
  )
  await stop.evaluate(el => el.scrollIntoView({ block: 'center' }))
  await twoFrames(page)
}

/** The top of the ghost section's stills block, in page coordinates, once it has risen into place: the pin sticks
    when it stands 40 px down (GhostStages.astro). */
async function stillsTop(page: Page): Promise<number> {
  const stills = page.locator('[data-ghost-stages]')
  await stills.scrollIntoViewIfNeeded()
  await expect(page.locator('section#ghost')).toHaveAttribute('data-entered', /./)
  await stills.evaluate(el =>
    Promise.allSettled(
      el
        .getAnimations()
        .filter(a => a instanceof CSSTransition)
        .map(a => a.finished)
    ).then(() => undefined)
  )
  return stills.evaluate(el => el.getBoundingClientRect().top + scrollY)
}

/** Each corner's state layer, its colour and opacity. */
const cornerStates = (page: Page) =>
  journey(page).evaluate(root =>
    [...root.querySelectorAll('[data-corner] > i')].map(layer => {
      const css = getComputedStyle(layer)
      return { colour: css.borderTopColor, opacity: Math.round(Number(css.opacity) * 100) / 100 }
    })
  )

/** A static frame shows: its corners drawn at full strength and its hairline outline there. */
const staticFrames = (page: Page) =>
  page.evaluate(() => {
    const term = document.querySelector('[data-terminal]')!
    const after = getComputedStyle(term, '::after')
    const tile = document.querySelector('[data-usage-tile]')!
    const brackets = getComputedStyle(tile.querySelector('[data-corners]')!)
    return {
      terminal: after.display !== 'none' && after.opacity === '1' && getComputedStyle(term).outlineColor !== 'rgba(0, 0, 0, 0)',
      tile: brackets.display !== 'none' && brackets.opacity === '1' && getComputedStyle(tile).outlineColor !== 'rgba(0, 0, 0, 0)'
    }
  })

test.describe('the journey at 1440', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test("at 1440 the frame passes stops 0/25/60/85% of the journey (scroll 0 to the dock) and docks in the status rail's slot", async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('data-journey', 'on')
    // 0%: the lens, the hero's own frame at rest.
    await scrollPage(page, 0)
    expectSameBox(await frameBox(page), await boxOf(page.locator('#top [data-frame]')), 'the lens')
    // 25%: the terminal; 60%: the context tile.
    await centre(page, terminal(page))
    expectSameBox(await frameBox(page), await boxOf(terminal(page)), 'the terminal')
    expectCornersAround(await corners(journey(page)), await boxOf(terminal(page)), 'the terminal')
    await centre(page, tileFrame(page))
    expectSameBox(await frameBox(page), await boxOf(tileFrame(page)), 'the context tile')
    expectCornersAround(await corners(journey(page)), await boxOf(tileFrame(page)), 'the context tile')
    // 85%: the ghost's slot from where the pin sticks, the stills 40 px down, through the 900 px pin while the mascot
    // lands there.
    const top = await stillsTop(page)
    await inTurn(
      [top - 40, top + 400, top - 40 + PIN].map(y => async () => {
        await scrollPage(page, y)
        expectSameBox(await frameBox(page), await boxOf(cells(page)), `the ghost's slot, ${String(y - top)} px past the stills' top`)
        await expect(page.locator('html')).toHaveAttribute('data-journey', 'on')
      })
    )
    // Then, as the install section comes into the window, it docks: the travelling frame goes and the slot frame shrinks
    // onto the rail's ghost, and stays there.
    const install = await page.locator('section#install').evaluate(el => el.getBoundingClientRect().top + scrollY)
    await scrollPage(page, install - 900 + 20)
    await expect(page.locator('html')).toHaveAttribute('data-journey', 'docked')
    await expect(journey(page)).toBeHidden()
    const dock = page.locator('[data-dock]')
    await expect(dock).toBeVisible()
    const transition = await dock
      .locator('[data-corner]')
      .first()
      .evaluate(el => getComputedStyle(el))
    expect(transition.transitionDuration).toBe('0.32s')
    expect(transition.transitionTimingFunction).toBe('cubic-bezier(0.2, 0.8, 0.2, 1)')
    await dock.evaluate(el => Promise.allSettled(el.getAnimations({ subtree: true }).map(a => a.finished)).then(() => undefined))
    expectSameBox(await boxOf(dock), await boxOf(railGhost(page)), 'the docked slot')
    expectCornersAround(await corners(dock), await boxOf(railGhost(page)), 'the docked slot')
    await scrollPage(page, install - 300)
    expectSameBox(await boxOf(dock), await boxOf(railGhost(page)), 'the docked slot, further down')
    // Back up, it undocks and travels again.
    await scrollPage(page, top + 400)
    await expect(page.locator('html')).toHaveAttribute('data-journey', 'on')
    expectSameBox(await frameBox(page), await boxOf(cells(page)), "the ghost's slot, back up")
  })

  test('a jump past the ghost section, by a link to a section below it, docks the frame at once', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('data-journey', 'on')
    await page.evaluate(() => document.querySelector('#install')?.scrollIntoView())
    await expect(page.locator('html')).toHaveAttribute('data-journey', 'docked')
    await page.evaluate(() => window.scrollTo(0, 0))
    await expect(page.locator('html')).toHaveAttribute('data-journey', 'on')
  })

  // Fix wave item 31 (task 15 minor 6): in a window taller than about 1,100 px the install section comes into view while
  // the ghost section still pins; the frame waits for the pin's foot, so the mascot's crossfade ends before it docks.
  test("in a 1300 px window the frame docks at the pin's foot, not when the install section shows", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1300 })
    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('data-journey', 'on')
    const top = await stillsTop(page)
    await scrollPage(page, top - 40 + PIN - 60)
    // Still pinned, and the install section already in the window.
    expect(await page.locator('section#install').evaluate(el => el.getBoundingClientRect().top < innerHeight)).toBe(true)
    await expect(page.locator('html')).toHaveAttribute('data-journey', 'on')
    await scrollPage(page, top - 40 + PIN + 60)
    await expect(page.locator('html')).toHaveAttribute('data-journey', 'docked')
    await scrollPage(page, top - 40 + PIN - 60)
    await expect(page.locator('html')).toHaveAttribute('data-journey', 'on')
  })

  // Fix wave item 22: a window as tall as the page leaves the journey nowhere to go; it stands down (the static frames
  // show) instead of throwing, and comes back when the page scrolls again.
  test('a window as tall as the page stands the journey down, without an error, and back up', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('data-journey', 'on')
    const fold = (shut: boolean) =>
      page.evaluate(on => document.querySelectorAll<HTMLElement>('main > section:not(#top), footer').forEach(el => (el.style.display = on ? 'none' : '')), shut)
    await fold(true)
    await page.setViewportSize({ width: 1440, height: 2400 })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(0)
    await expect(page.locator('html')).not.toHaveAttribute('data-journey')
    await fold(false)
    await page.setViewportSize({ width: 1440, height: 900 })
    await expect(page.locator('html')).toHaveAttribute('data-journey', /on|docked/)
    expect(errors).toEqual([])
  })

  test("docked, the ghost's slot draws no corners of its own: one gold frame, the dock's", async ({ page }) => {
    await page.goto('/')
    const slotCorners = page.locator('#ghost [data-still="ghost"] .corners')
    await expect(page.locator('html')).toHaveAttribute('data-journey', 'on')
    expect(await slotCorners.evaluate(el => getComputedStyle(el).display)).toBe('none')
    await page.evaluate(() => document.querySelector('#install')?.scrollIntoView())
    await expect(page.locator('html')).toHaveAttribute('data-journey', 'docked')
    await expect(page.locator('[data-dock]')).toBeVisible()
    expect(await slotCorners.evaluate(el => getComputedStyle(el).display)).toBe('none')
  })

  test('a window that only grows taller re-centres the stops: the frame meets the tile again', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('data-journey', 'on')
    await centre(page, tileFrame(page))
    expectSameBox(await frameBox(page), await boxOf(tileFrame(page)), 'the context tile, 900 px tall')
    // The page's width, and so its layout and body box, stay the same: only the window's height changes.
    await page.setViewportSize({ width: 1440, height: 1050 })
    await tileFrame(page).evaluate(el => el.scrollIntoView({ block: 'center' }))
    await expect
      .poll(async () => {
        await twoFrames(page)
        const [frame, tile] = [await frameBox(page), await boxOf(tileFrame(page))]
        return Math.max(...(['x', 'y', 'width', 'height'] as const).map(key => Math.abs(frame[key] - tile[key])))
      })
      .toBeLessThanOrEqual(1)
  })

  test('its corners take the eye state', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('data-journey', 'on')
    // Gold at the lens and the terminal: the state layer is out.
    await scrollPage(page, 0)
    await expect
      .poll(() =>
        journey(page)
          .locator('[data-corner]')
          .first()
          .evaluate(el => getComputedStyle(el).borderTopColor)
      )
      .toBe(GOLD)
    await centre(page, terminal(page))
    expect((await cornerStates(page)).map(s => s.opacity)).toEqual([0, 0, 0, 0])
    // At the tile it is in, in the state's colour, and follows the slider.
    await centre(page, tileFrame(page))
    await slider(page).fill('90')
    await expect.poll(() => cornerStates(page)).toEqual(Array.from({ length: 4 }, () => ({ colour: HOT, opacity: 1 })))
    await slider(page).fill('30')
    await expect.poll(() => cornerStates(page)).toEqual(Array.from({ length: 4 }, () => ({ colour: CALM, opacity: 1 })))
  })

  test('no layout reads on scroll: a trace of scrolling the journey holds no layout inside a scroll handler', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('data-journey', 'on')
    await page.mouse.move(720, 450)
    const before = await frameBox(page)
    const cdp = await page.context().newCDPSession(page)
    const events: TraceEvent[] = []
    cdp.on('Tracing.dataCollected', ({ value }) => events.push(...(value as unknown[]).filter(isTraceEvent)))
    const done = new Promise<void>(resolve => cdp.once('Tracing.tracingComplete', () => resolve()))
    await cdp.send('Tracing.start', { categories: 'devtools.timeline,disabled-by-default-devtools.timeline', transferMode: 'ReportEvents' })
    await inTurn(
      Array.from({ length: 12 }, () => async () => {
        await page.mouse.wheel(0, 200)
        await twoFrames(page)
      })
    )
    await cdp.send('Tracing.end')
    await done
    const after = await frameBox(page)
    // The frame moved: the journey ran while the trace was on.
    expect(Math.abs(after.y - before.y) + Math.abs(after.width - before.width)).toBeGreaterThan(10)
    const scrolls = events.filter(e => e.name === 'EventDispatch' && e.args?.data?.type === 'scroll' && e.dur !== undefined)
    expect(scrolls.length).toBeGreaterThan(0)
    const inside = events.filter(
      e => (e.name === 'Layout' || e.name === 'UpdateLayoutTree') && scrolls.some(s => s.tid === e.tid && e.ts >= s.ts && e.ts <= s.ts + (s.dur ?? 0))
    )
    expect(inside.map(e => e.name)).toEqual([])
  })

  test('below 1024 and without @supports the static frames show: without scroll timelines', async ({ page }) => {
    await page.addInitScript(() => {
      const supports = CSS.supports.bind(CSS)
      CSS.supports = (...args: [string, string?]) =>
        args.join(':').includes('animation-timeline') ? false : args.length === 1 ? supports(args[0]) : supports(args[0], args[1] ?? '')
    })
    await page.goto('/')
    await expect(page.locator('#top [data-frame]')).toBeVisible()
    await terminal(page).scrollIntoViewIfNeeded()
    await expect(page.locator('section#demo')).toHaveAttribute('data-entered', 'view')
    await expect(page.locator('html')).not.toHaveAttribute('data-journey')
    await expect(journey(page)).toBeHidden()
    await expect.poll(() => staticFrames(page)).toEqual({ terminal: true, tile: true })
  })

  test('reduced motion crossfades, idle at load', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    expect(await page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length)).toBe(0)
    await expect(page.locator('html')).not.toHaveAttribute('data-journey')
    await expect(journey(page)).toBeHidden()
    // The terminal's frame waits, then fades in, opacity only, as its section enters.
    const after = () => terminal(page).evaluate(el => getComputedStyle(el, '::after'))
    expect((await after()).opacity).toBe('0')
    await terminal(page).scrollIntoViewIfNeeded()
    await expect(page.locator('section#demo')).toHaveAttribute('data-entered', 'view')
    const css = await after()
    expect(css.transitionProperty).toContain('opacity')
    expect(css.transitionDuration).toContain('0.24s')
    await centre(page, tileFrame(page))
    await expect.poll(() => staticFrames(page)).toEqual({ terminal: true, tile: true })
  })
})

test.describe('the journey at 390', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('below 1024 and without @supports the static frames show: at 390', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('html')).not.toHaveAttribute('data-journey')
    await expect(journey(page)).toBeHidden()
    await expect(page.locator('#top [data-frame]')).toBeVisible()
    await tileFrame(page).scrollIntoViewIfNeeded()
    await expect(page.locator('section#status-line')).toHaveAttribute('data-entered', 'view')
    await expect.poll(() => staticFrames(page)).toEqual({ terminal: true, tile: true })
  })
})
