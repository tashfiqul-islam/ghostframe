// Screenshots of every state the site builds, each beside the same frame of its artboard, for the design review.
// Usage, after `mise run build`: bun tests/shots.ts [outDir]. It builds nothing: it serves dist/ with tests/serve.ts on a
// free port (never 4400, the browser tests' port), drives Chrome, and writes <state>-<width>-site.png and
// <state>-<width>-ref.png. GF_REFERENCE names the folder of reference pages (docs/design/website/reference in a
// checkout that has them); there is no default. GF_SHOTS keeps only the states whose name starts with it.
import { existsSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium, type Browser, type Page } from '@playwright/test'

const site = join(import.meta.dir, '..')
const outDir = resolve(site, Bun.argv[2] ?? '../.superpowers/sdd/pr-1/shots/final')
const referenceEnv = Bun.env['GF_REFERENCE']
if (!referenceEnv) throw new Error('set GF_REFERENCE to the folder of reference pages (docs/design/website/reference)')
const referenceDir: string = referenceEnv
if (!existsSync(join(referenceDir, 'Nav.html'))) throw new Error(`no reference pages in ${referenceDir}: set GF_REFERENCE`)
if (!existsSync(join(site, 'dist', 'index.html'))) throw new Error('no dist/index.html: run `mise run build` first')

interface Clip {
  x: number
  y: number
  width: number
  height: number
}

/** One side of a pair: the page, its window, and what to do before the shot; `act` returns the crop in window pixels. */
interface Side {
  url: string
  width: number
  act: (page: Page, clipWidth: number) => Promise<Clip>
  /** A frame of the page's own CSS animations: each is paused at this many ms as soon as the page loads (the boot). */
  at?: number
}

interface Pair {
  state: string
  width: number
  site: Side
  ref: Side
  /** The site's window as tall as the reference's crop (the menu sheet fills the artboard panel's height). */
  siteHeightFromRef?: boolean
}

/** The page box of the first element matching `selector`, in window pixels; fails when it is missing or not drawn. */
async function box(page: Page, selector: string): Promise<Clip> {
  const found = await page.evaluate(sel => {
    const el = document.querySelector(sel)
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { x: r.x, y: r.y, width: r.width, height: r.height }
  }, selector)
  if (!found || found.width === 0 || found.height === 0) throw new Error(`${page.url()}: no drawn ${selector}`)
  return found
}

/** Grows the window to the whole page so nothing scrolls and nothing fixed moves; the window keeps its width. */
async function tall(page: Page): Promise<void> {
  const width = page.viewportSize()?.width
  if (width === undefined) throw new Error('the page has no window size')
  const height = await page.evaluate(() => document.documentElement.scrollHeight)
  await page.setViewportSize({ width, height })
  const after = await page.evaluate(() => document.documentElement.scrollHeight)
  if (after > height) throw new Error(`${page.url()}: the page grew from ${String(height)} to ${String(after)} px when the window did`)
}

/** Fonts loaded, then time for the script-driven steps the shot's `animations: 'disabled'` cannot finish (decode, rAF). */
async function settle(page: Page): Promise<void> {
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  await page.waitForTimeout(600)
}

const band =
  (y: number, height: number) =>
  (_page: Page, clipWidth: number): Promise<Clip> =>
    Promise.resolve({ x: 0, y, width: clipWidth, height })

const pointerAt =
  (x: number, y: number, then: Side['act']) =>
  async (page: Page, clipWidth: number): Promise<Clip> => {
    await page.mouse.move(x, y)
    return then(page, clipWidth)
  }

const scrolledTo =
  (y: number, then: Side['act']) =>
  async (page: Page, clipWidth: number): Promise<Clip> => {
    await page.evaluate(top => window.scrollTo(0, top), y)
    return then(page, clipWidth)
  }

/** The band around the first element matching `selector`: 24 px above it, `height` tall. */
const around =
  (selector: string, height: number) =>
  async (page: Page, clipWidth: number): Promise<Clip> => {
    await tall(page)
    const b = await box(page, selector)
    return { x: 0, y: b.y - 24, width: clipWidth, height }
  }

/** The whole box of `selector` (the window grown first), and with `lightAt` the pointer at that share of `target`. */
const whole =
  (selector: string, lightAt?: { target: string; x: number; y: number }) =>
  async (page: Page, clipWidth: number): Promise<Clip> => {
    await tall(page)
    if (lightAt) {
      const t = await box(page, lightAt.target)
      await page.mouse.move(t.x + t.width * lightAt.x, t.y + t.height * lightAt.y)
    }
    const b = await box(page, selector)
    return { x: 0, y: b.y, width: clipWidth, height: b.height }
  }

/** The band around the first element matching `selector`, with its text selected. */
const selected =
  (selector: string) =>
  async (page: Page, clipWidth: number): Promise<Clip> => {
    await page.evaluate(sel => {
      const el = document.querySelector(sel)
      if (!el) throw new Error(`no ${sel} to select`)
      getSelection()?.selectAllChildren(el)
    }, selector)
    const b = await box(page, selector)
    return { x: 0, y: b.y - 24, width: clipWidth, height: b.height + 48 }
  }

/** The whole page, the window grown to it first. */
async function fullPage(page: Page, clipWidth: number): Promise<Clip> {
  await tall(page)
  const height = await page.evaluate(() => document.documentElement.scrollHeight)
  return { x: 0, y: 0, width: clipWidth, height }
}

/** The whole page after clicking the first element matching `selector` (a board's own filter chip or rail link). */
const clickedThen =
  (selector: string, then: Side['act']) =>
  async (page: Page, clipWidth: number): Promise<Clip> => {
    await page.click(selector)
    return then(page, clipWidth)
  }

/** The first viewport after scrolling the first element matching `selector` to its top (the rail marker follows). */
const scrolledToElement =
  (selector: string) =>
  async (page: Page, clipWidth: number): Promise<Clip> => {
    await page.evaluate(sel => {
      const el = document.querySelector(sel)
      if (!el) throw new Error(`no ${sel} to scroll to`)
      el.scrollIntoView({ block: 'start' })
    }, selector)
    return { x: 0, y: 0, width: clipWidth, height: 900 }
  }

/** The band around the first element matching `selector`, after pressing `key` (f reaches the filter). */
const pressedThen =
  (key: string, selector: string, height: number) =>
  async (page: Page, clipWidth: number): Promise<Clip> => {
    await page.keyboard.press(key)
    const b = await box(page, selector)
    return { x: 0, y: b.y - 24, width: clipWidth, height }
  }

/** The artboard's 390 menu panel: the outermost 390 px box around the menu bar of the Nav board. */
async function menuPanel(page: Page): Promise<Clip> {
  await tall(page)
  const found = await page.evaluate(() => {
    let el = document.querySelector('[data-mnav]')
    while (el?.parentElement && el.parentElement.getBoundingClientRect().width <= 392) el = el.parentElement
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { x: r.x, y: r.y, width: r.width, height: r.height }
  })
  if (!found) throw new Error('the Nav board has no [data-mnav] panel')
  return found
}

function pairs(origin: string): Pair[] {
  const at = (path: string) => `${origin}${path}`
  const ref = (file: string) => pathToFileURL(join(referenceDir, file)).href
  const landing1440 = ref('Page-1440-a.html')
  const landing390 = ref('Page-390-a.html')
  const list: Pair[] = [
    // The nav at the top of the landing page, with the column ruler under it at 1440.
    { state: 'nav-top', width: 1440, site: { url: at('/'), width: 1440, act: band(0, 96) }, ref: { url: landing1440, width: 1440, act: band(0, 96) } },
    { state: 'nav-top', width: 390, site: { url: at('/'), width: 390, act: band(0, 80) }, ref: { url: landing390, width: 390, act: band(0, 80) } },
    // The pointer on "02 Status line" (x 372 to 516 in both): the frame moves there and the label decodes once.
    {
      state: 'nav-hover',
      width: 1440,
      site: { url: at('/'), width: 1440, act: pointerAt(444, 40, band(0, 80)) },
      ref: { url: landing1440, width: 1440, act: pointerAt(444, 40, band(0, 80)) }
    },
    // The frame on the current page: the release notes, against the Nav board's third row (its links sit 20 px lower).
    {
      state: 'nav-current',
      width: 1440,
      site: { url: at('/releases/'), width: 1440, act: band(0, 80) },
      ref: { url: ref('Nav.html'), width: 1440, act: band(641, 80) }
    },
    // Docked after 200 px of scroll (the landing page here can scroll only 109 px at 900 px tall).
    {
      state: 'nav-docked',
      width: 1440,
      site: { url: at('/'), width: 1440, act: scrolledTo(200, band(0, 80)) },
      ref: { url: landing1440, width: 1440, act: scrolledTo(200, band(0, 80)) }
    },
    // At 390 no bar docks: the 56 px bar scrolls away. The landing page cannot scroll at 390 yet, so the 404 stands in.
    {
      state: 'nav-docked',
      width: 390,
      site: { url: at('/does-not-exist/'), width: 390, act: scrolledTo(200, band(0, 80)) },
      ref: { url: landing390, width: 390, act: scrolledTo(200, band(0, 80)) }
    },
    // The 390 menu sheet open on the release notes (the board marks Release notes current), in a window as tall as the
    // board's panel.
    {
      state: 'menu-sheet',
      width: 390,
      siteHeightFromRef: true,
      site: {
        url: at('/releases/'),
        width: 390,
        act: async page => {
          await page.click('[data-menu-button]')
          return box(page, 'dialog[open]')
        }
      },
      ref: { url: ref('Nav.html'), width: 1440, act: menuPanel }
    },
    // The 404 at rest with the pointer on the frame's centre (searching), then on the ghost (found).
    {
      state: 'not-found-searching',
      width: 1440,
      site: { url: at('/does-not-exist/'), width: 1440, act: pointerAt(1024, 384, band(0, 900)) },
      ref: { url: ref('NotFound.html'), width: 1440, act: pointerAt(1024, 384, band(0, 900)) }
    },
    {
      state: 'not-found-found',
      width: 1440,
      site: { url: at('/does-not-exist/'), width: 1440, act: pointerAt(1264, 302, band(0, 900)) },
      ref: { url: ref('NotFound.html'), width: 1440, act: pointerAt(1264, 302, band(0, 900)) }
    },
    // No 390 board exists for the 404: the reference is the 1440 board in a 390 window, its left 390 px. The site's
    // 390 layout is its own (owner, 2026-11-30), shown down to the status rail.
    {
      state: 'not-found',
      width: 390,
      site: { url: at('/does-not-exist/'), width: 390, act: whole('[data-search-board]') },
      ref: { url: ref('NotFound.html'), width: 390, act: band(0, 900) }
    },
    // The same 390 layout at the widths with no board: the 560 px column at 1023 and 768, the narrowest phone at 320.
    ...[1023, 768, 320].map(width => ({
      state: 'not-found',
      width,
      site: { url: at('/does-not-exist/'), width, act: whole('[data-search-board]') },
      ref: { url: ref('NotFound.html'), width, act: band(0, 900) }
    })),
    // The scaled 1440 stage at 1024 and the 1440 board at rest, its left 1024 px, both untouched by the 390 layout.
    {
      state: 'not-found',
      width: 1024,
      site: { url: at('/does-not-exist/'), width: 1024, act: band(0, 900) },
      ref: { url: ref('NotFound.html'), width: 1440, act: band(0, 900) }
    },
    {
      state: 'not-found',
      width: 1440,
      site: { url: at('/does-not-exist/'), width: 1440, act: band(0, 900) },
      ref: { url: ref('NotFound.html'), width: 1440, act: band(0, 900) }
    },
    // The hero at rest, then with the pointer at (600, 400) on the board: the lens on column 39, row 11. At 1280 and 1024
    // the stage is the 1440 board scaled by k, beside the board itself; at 390, Page-390-a down to the status rail.
    ...[1440, 1280, 1024].flatMap(width => [
      { state: 'hero', width, site: { url: at('/'), width, act: band(0, 900) }, ref: { url: landing1440, width: 1440, act: band(0, 900) } },
      {
        state: 'hero-lens',
        width,
        site: { url: at('/'), width, act: pointerAt((600 * width) / 1440, 96 + ((400 - 96) * width) / 1440, band(0, 900)) },
        ref: { url: landing1440, width: 1440, act: pointerAt(600, 400, band(0, 900)) }
      }
    ]),
    { state: 'hero', width: 390, site: { url: at('/'), width: 390, act: band(0, 794) }, ref: { url: landing390, width: 390, act: band(0, 794) } },
    // The hero's status rail with the sample session: at the stage's foot at 1440 (800 px down), the one plain line at
    // 390 (728 px down Page-390-a).
    {
      state: 'status-rail',
      width: 1440,
      site: { url: at('/'), width: 1440, act: whole('#top [data-status-rail]') },
      ref: { url: landing1440, width: 1440, act: band(800, 100) }
    },
    {
      state: 'status-rail',
      width: 390,
      site: { url: at('/'), width: 390, act: whole('#top [data-status-rail]') },
      ref: { url: landing390, width: 390, act: band(728, 64) }
    },
    // A paragraph with its text selected (owner, 2026-11-30: a neutral selection), against the 404 board's own words.
    {
      state: 'selection',
      width: 1440,
      site: { url: at('/does-not-exist/'), width: 1440, act: selected('main p:not([translate])') },
      ref: { url: ref('NotFound.html'), width: 1440, act: selected('p') }
    }
  ]
  // The release notes' joined filter chips: the walking skeleton's page, drawn here for their outline colour, one of the
  // colours stack.md left unplaced.
  for (const width of [1440, 390]) {
    list.push({
      state: 'release-filters',
      width,
      site: { url: at('/releases/'), width, act: around('button[aria-pressed]', 96) },
      ref: { url: ref(`Releases-${String(width)}.html`), width, act: around('button[aria-pressed]', 96) }
    })
  }
  // The anatomy and the Cockpit features at 1440, 1024 and 390, each whole, beside its board section (data-sec 1 and 3,
  // 101 and 103 at 390). No board is 1024 wide: its reference is the 1440 board's section, its left 1024 px.
  for (const width of [1440, 1024, 390]) {
    const phone = width === 390
    for (const [state, id, sec] of [
      ['anatomy', 'anatomy', 1],
      ['cockpit', 'cockpit', 3]
    ] as const) {
      list.push({
        state,
        width,
        site: { url: at('/'), width, act: whole(`#${id}`) },
        ref: { url: phone ? landing390 : landing1440, width: phone ? 390 : 1440, act: whole(`section[data-sec="${String(phone ? sec + 100 : sec)}"]`) }
      })
    }
  }
  // The demo, whole, at 1440, 1280, 1024 and 390, beside its board section (data-sec 2, 102 at 390); 1280 and 1024 beside
  // the 1440 board's, its left part.
  for (const width of [1440, 1280, 1024, 390]) {
    const phone = width === 390
    list.push({
      state: 'demo',
      width,
      site: { url: at('/'), width, act: whole('#demo') },
      ref: { url: phone ? landing390 : landing1440, width: phone ? 390 : 1440, act: whole(`section[data-sec="${phone ? '102' : '2'}"]`) }
    })
  }
  // The grid and the footer at 1440, 1024 and 390. No board is 1024 wide: its reference is the 1440 board's left 1024 px.
  for (const width of [1440, 1024, 390]) {
    const phone = width === 390
    const refWidth = phone ? 390 : 1440
    const refLanding = phone ? landing390 : landing1440
    const refFooter = phone ? ref('Page-390-b.html') : ref('Footer.html')
    const refFooterBox = phone ? 'section[data-sec]:last-of-type' : 'section[data-sec]'
    list.push(
      {
        state: 'grid-rulers',
        width,
        site: { url: at('/'), width, act: band(phone ? 48 : 64, 176) },
        ref: { url: refLanding, width: refWidth, act: band(phone ? 48 : 64, 176) }
      },
      {
        state: 'title-block',
        width,
        site: { url: at('/'), width, act: around('[data-title-block]', 96) },
        ref: { url: refLanding, width: refWidth, act: around('section[data-sec]', 96) }
      },
      {
        state: 'footer-rest',
        width,
        site: { url: at('/'), width, act: whole('footer') },
        ref: { url: refFooter, width: refWidth, act: whole(refFooterBox) }
      },
      {
        state: 'footer-light',
        width,
        site: { url: at('/'), width, act: whole('footer', { target: '[data-wordmark]', x: 0.3, y: 0.5 }) },
        ref: { url: refFooter, width: refWidth, act: whole(refFooterBox, { target: '[data-wm], .wm', x: 0.3, y: 0.5 }) }
      }
    )
  }
  // The release notes (Releases-1440 and Releases-390), each state whole: at rest, filtered to Fixes and to Internal
  // (the board's own chips; the site's ?show=), at 1440, 1024 and 390. No board is 1024 wide: its reference is the 1440
  // board, its left 1024 px.
  for (const width of [1440, 1024, 390]) {
    const board = ref(`Releases-${width === 390 ? '390' : '1440'}.html`)
    const refWidth = width === 390 ? 390 : 1440
    for (const [state, show, chip] of [
      ['releases', '', ''],
      ['releases-fixes', '?show=fixes', 'FIXES'],
      ['releases-internal', '?show=internal', 'INTERNAL']
    ] as const) {
      list.push({
        state,
        width,
        site: { url: at(`/releases/${show}`), width, act: fullPage },
        ref: { url: board, width: refWidth, act: chip ? clickedThen(`[data-f="${chip}"]`, fullPage) : fullPage }
      })
    }
  }
  // At 1440: f puts focus on the first chip, and the rail marks the part in view (Fixes, scrolled to its top).
  const releases1440 = ref('Releases-1440.html')
  list.push(
    {
      state: 'releases-f',
      width: 1440,
      site: { url: at('/releases/'), width: 1440, act: pressedThen('f', 'button[aria-pressed]', 96) },
      ref: { url: releases1440, width: 1440, act: pressedThen('f', '[data-f]', 96) }
    },
    {
      state: 'releases-rail',
      width: 1440,
      site: { url: at('/releases/'), width: 1440, act: scrolledToElement('#v1\\.0\\.0-fixes') },
      ref: { url: releases1440, width: 1440, act: clickedThen('[data-rk="Fixes"]', band(0, 900)) }
    },
    // At 390 the rail is the section picker, a native select.
    {
      state: 'releases-picker',
      width: 390,
      site: { url: at('/releases/'), width: 390, act: around('[data-section-picker]', 120) },
      ref: { url: ref('Releases-390.html'), width: 390, act: around('button[aria-haspopup]', 120) }
    }
  )
  // The boot curtain at 1440 beside the Boot board, frozen at each step of its timeline (HANDOFF 10.1): attach, read,
  // resolve, dock, wake, cut. A fresh page each, so the once-per-session gate lets it play.
  for (const ms of [0, 420, 630, 1300, 1500, 1650]) {
    list.push({
      state: `boot-${String(ms)}`,
      width: 1440,
      site: { url: at('/'), width: 1440, act: band(0, 900), at: ms },
      ref: { url: ref('Boot.html'), width: 1440, act: band(0, 900), at: ms }
    })
  }
  return list
}

async function shoot(browser: Browser, side: Side, clipWidth: number, height: number, file: string): Promise<Clip> {
  const page = await browser.newPage({ viewport: { width: side.width, height }, reducedMotion: 'no-preference' })
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(side.url)
  if (side.at !== undefined) {
    // Frozen before the fonts settle: the boot leaves at 2400 ms, and a paused animation keeps its frame in the shot.
    await page.evaluate(ms => {
      // Time-based ones only: a scroll-driven animation's time is a progress, not ms.
      for (const animation of document.getAnimations().filter(a => a.timeline instanceof DocumentTimeline)) {
        animation.pause()
        animation.currentTime = ms
      }
    }, side.at)
  }
  await settle(page)
  const clip = await side.act(page, clipWidth)
  await settle(page)
  await page.screenshot({ path: file, clip, animations: side.at === undefined ? 'disabled' : 'allow' })
  await page.close()
  if (errors.length > 0) throw new Error(`${side.url}: ${errors.join('; ')}`)
  return clip
}

async function serverUp(port: number, left: number): Promise<void> {
  const up = await fetch(`http://localhost:${String(port)}/__health`).then(
    r => r.ok,
    () => false
  )
  if (up) return
  if (left === 0) throw new Error('the server did not start within 10 s')
  await Bun.sleep(100)
  return serverUp(port, left - 1)
}

// A free port: the system picks one; 4400 belongs to the browser tests.
const probe = Bun.serve({ port: 0, fetch: () => new Response() })
const port = probe.port
await probe.stop()
if (port === undefined || port === 4400) throw new Error(`no usable free port (got ${String(port)})`)

mkdirSync(outDir, { recursive: true })
const server = Bun.spawn(['bun', join(site, 'tests/serve.ts'), join(site, 'dist'), String(port)], { stdout: 'ignore' })
const browser = await chromium.launch({ channel: 'chrome' })
try {
  await serverUp(port, 100)
  // GF_SHOTS, when set, keeps only the states whose name starts with it (`releases`, `boot`).
  const only = Bun.env['GF_SHOTS'] ?? ''
  for (const pair of pairs(`http://localhost:${String(port)}`).filter(p => p.state.startsWith(only))) {
    const name = `${pair.state}-${String(pair.width)}`
    const refClip = await shoot(browser, pair.ref, pair.width, 900, join(outDir, `${name}-ref.png`))
    await shoot(browser, pair.site, pair.width, pair.siteHeightFromRef ? refClip.height : 900, join(outDir, `${name}-site.png`))
    console.log(name)
  }
} finally {
  await browser.close()
  server.kill()
}
console.log(`shots in ${outDir}`)
