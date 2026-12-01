import { expect, test, type Page } from '@playwright/test'
import { groupKey } from '#build/release-notes/releases'
import { siteData } from '#build/site-data/site-data'

// The rail marker (GLOSSARY: rail marker; HANDOFF 16, step 4): as a part of the release crosses the band 20% to 30%
// down the window, the gold marker slides to its rail link, translateY(index * 36px) over 380 ms --ease-weight (no
// transition under reduced motion), and that link is aria-current="location". An IntersectionObserver drives it: no
// scroll handler, so nothing reads layout on scroll.

const { releases } = siteData()
const newest = releases[0]!
const rail = (page: Page) => page.locator(`article[id="v${newest.version}"] [data-release-rail]`)
const marker = (page: Page) => rail(page).locator('[data-rail-marker]')
const twoFrames = (page: Page) => page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))))

/** Scrolls the part's top to 25% down the window, inside the observer's band. */
async function toPart(page: Page, part: string): Promise<void> {
  await page.evaluate(id => {
    const el = document.getElementById(id)!
    scrollTo(0, el.getBoundingClientRect().top + scrollY - innerHeight * 0.25)
  }, `v${newest.version}-${part}`)
}

/** Each pixel of a one-pixel-tall shot, as [r, g, b]. */
async function pixels(page: Page, clip: { x: number; y: number; width: number; height: number }): Promise<number[][]> {
  const png = await page.screenshot({ clip })
  return page.evaluate(
    async src => {
      const image = new Image()
      image.src = src
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const context = canvas.getContext('2d')
      if (!context) throw new Error('no 2d context')
      context.drawImage(image, 0, 0)
      const data = context.getImageData(0, 0, image.width, image.height).data
      return Array.from({ length: data.length / 4 }, (_, i) => [data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!])
    },
    `data:image/png;base64,${png.toString('base64')}`
  )
}

/** A pixel near --gold (#ffc83d). */
const gold = (p: number[]) => p[0]! > 200 && p[1]! > 150 && p[2]! < 120

type TraceEvent = { name: string; ts: number; dur?: number; tid: number; args?: { data?: { type?: string } } }
const isTraceEvent = (e: unknown): e is TraceEvent => typeof e === 'object' && e !== null && 'name' in e && 'ts' in e && 'tid' in e

test.describe('the rail marker at 1440', () => {
  test.use({ viewport: { width: 1440, height: 900 } })
  test.skip(!newest.groups.some(g => g.name === 'Fixes'), 'the newest release has no Fixes group')

  test('scrolling to Fixes slides the marker to its link over 380 ms --ease-weight, and marks the link current', async ({ page }) => {
    await page.goto('/releases/')
    const parts = await rail(page)
      .locator('a[data-part]')
      .evaluateAll(els => els.map(el => el.getAttribute('data-part')))
    const index = parts.indexOf('fixes')
    await toPart(page, 'fixes')
    await expect(rail(page).locator('a[data-part="fixes"]')).toHaveAttribute('aria-current', 'location')
    await expect(rail(page).locator('a[aria-current]')).toHaveCount(1)
    await expect(marker(page)).toHaveCSS('transition-duration', '0.38s')
    await expect(marker(page)).toHaveCSS('transition-timing-function', 'cubic-bezier(0.16, 1, 0.3, 1)')
    await expect(marker(page)).toHaveCSS('transition-property', 'transform')
    await expect.poll(() => marker(page).evaluate(el => new DOMMatrix(getComputedStyle(el).transform).m42)).toBe(index * 36)
  })

  // The marker's step is the row's own height, one token (--rail-row) the build hands the script as data-row: the
  // board's 36 px, and a changed row moves both.
  test("steps the marker by the rendered row: data-row is the links' height, 36 px", async ({ page }) => {
    await page.goto('/releases/')
    const heights = await rail(page)
      .locator('a[data-part]')
      .evaluateAll(els => els.map(el => el.getBoundingClientRect().height))
    await expect(rail(page)).toHaveAttribute('data-row', '36')
    expect(new Set(heights)).toEqual(new Set([36]))
  })

  // Releases-1440 draws the version's frame 16 px out from the rail, with a gold corner at each of its four corners;
  // the entry's clipping wrapper must not cut the left two away.
  test("the version's frame shows all four gold corners", async ({ page }) => {
    // The frame's foot sits below a 900 px window at rest: a taller one shows the whole frame.
    await page.setViewportSize({ width: 1440, height: 1100 })
    await page.goto('/releases/')
    const tag = await rail(page).locator('.tag').boundingBox()
    if (!tag) throw new Error('the rail has no drawn version frame')
    // A row of pixels 1 px above the frame and one 1 px below it, inside the corners' 2 px arms: each sampled 6 px in
    // from either side, top left, top right, bottom left, bottom right.
    const [x, width] = [Math.round(tag.x) - 2, Math.round(tag.width) + 4]
    const [top, bottom] = await Promise.all([
      pixels(page, { x, y: Math.round(tag.y) - 1, width, height: 1 }),
      pixels(page, { x, y: Math.round(tag.y + tag.height), width, height: 1 })
    ])
    expect([top[4]!, top[top.length - 5]!, bottom[4]!, bottom[bottom.length - 5]!].map(gold)).toEqual([true, true, true, true])
  })

  test('under reduced motion the marker jumps', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/releases/')
    await toPart(page, 'fixes')
    await expect(rail(page).locator('a[data-part="fixes"]')).toHaveAttribute('aria-current', 'location')
    await expect(marker(page)).toHaveCSS('transition-duration', '0s')
  })

  test('a filter that hides the part in view takes its current mark too', async ({ page }) => {
    const other = groupKey(newest.groups.find(g => g.name !== 'Fixes')!.name)
    await page.goto('/releases/')
    await toPart(page, 'fixes')
    await expect(rail(page).locator('a[data-part="fixes"]')).toHaveAttribute('aria-current', 'location')
    // Pressed where it stands, so the press scrolls nothing.
    await page.locator(`[data-filter="${other}"]`).evaluate((chip: HTMLElement) => chip.click())
    await expect(rail(page).locator('a[data-part="fixes"]')).toBeHidden()
    await expect(rail(page).locator('a[hidden][aria-current]')).toHaveCount(0)
  })

  test('no layout reads on scroll: a trace of scrolling the entry holds no layout inside a scroll handler', async ({ page }) => {
    await page.goto('/releases/')
    const first = await rail(page).locator('a[data-part]').first().getAttribute('data-part')
    await toPart(page, first!)
    await expect(rail(page).locator('a[aria-current]')).toHaveAttribute('data-part', first!)
    await page.mouse.move(720, 450)
    const cdp = await page.context().newCDPSession(page)
    const events: TraceEvent[] = []
    cdp.on('Tracing.dataCollected', ({ value }) => events.push(...(value as unknown[]).filter(isTraceEvent)))
    const done = new Promise<void>(resolve => cdp.once('Tracing.tracingComplete', () => resolve()))
    await cdp.send('Tracing.start', { categories: 'devtools.timeline,disabled-by-default-devtools.timeline', transferMode: 'ReportEvents' })
    await Array.from({ length: 12 }).reduce<Promise<void>>(async before => {
      await before
      await page.mouse.wheel(0, 300)
      await twoFrames(page)
    }, Promise.resolve())
    await cdp.send('Tracing.end')
    await done
    // The marker moved on while the trace was on.
    await expect(rail(page).locator('a[aria-current]')).not.toHaveAttribute('data-part', first!)
    const scrolls = events.filter(e => e.name === 'EventDispatch' && e.args?.data?.type === 'scroll' && e.dur !== undefined)
    expect(scrolls.length).toBeGreaterThan(0)
    const inside = events.filter(
      e => (e.name === 'Layout' || e.name === 'UpdateLayoutTree') && scrolls.some(s => s.tid === e.tid && e.ts >= s.ts && e.ts <= s.ts + (s.dur ?? 0))
    )
    expect(inside.map(e => e.name)).toEqual([])
  })
})
