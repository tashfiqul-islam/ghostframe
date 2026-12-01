import { expect, test, type Page } from '@playwright/test'

// The sections' side glows (Page-1440-a): the soft teal glow at the left of the anatomy and the Cockpit features
// (data-sec 1 and 3; the footer draws the same), radial-gradient(closest-side, Fog at 6%, transparent), 820 x 520,
// 260 px left of the page; and the dusk glow at the right of the demo and the status line (data-sec 2 and 4),
// rgba(76,73,86,.26), the same size, 260 px right of the page. Each sits 120 px down the section, blurred 30 px, clipped to the section. The page draws
// each as its blurred result, one gradient that the section paints behind its content (no element, no filter), its
// ellipse the board's grown by the blur's reach, and its profile along both centre lines within 2/255 of the board's
// gradient run through the board's blur. 390 draws none.

const BOARD = { offset: -260, top: 120, width: 820, height: 520, blur: 30 }
const PAD = { x: 34, y: 30 }
// The column's margin at 1440: the image reaches from the section out to the page's edge.
const OUTSET = 80
const GLOWS = [
  { id: 'anatomy', side: 'left', colour: '--side-glow', channel: 1 },
  { id: 'cockpit', side: 'left', colour: '--side-glow', channel: 1 },
  { id: 'demo', side: 'right', colour: '--side-glow-dusk', channel: 2 },
  { id: 'status-line', side: 'right', colour: '--side-glow-dusk', channel: 2 },
  // Page-1440-b draws the same pair on the ghost section, compatibility and privacy (data-sec 5, 7 and 9, left), and on
  // install, how it works and the FAQ (data-sec 6, 8 and 10, right).
  { id: 'ghost', side: 'left', colour: '--side-glow', channel: 1 },
  { id: 'install', side: 'right', colour: '--side-glow-dusk', channel: 2 },
  { id: 'compatibility', side: 'left', colour: '--side-glow', channel: 1 },
  { id: 'how-it-works', side: 'right', colour: '--side-glow-dusk', channel: 2 },
  { id: 'privacy', side: 'left', colour: '--side-glow', channel: 1 },
  { id: 'faq', side: 'right', colour: '--side-glow-dusk', channel: 2 }
] as const

/** The section's glow: its gradient, where the section sits on the page, and the glow colour as rgba(). */
async function read(page: Page, id: string, token: string) {
  return page.locator(`section#${id}`).evaluate((section, name) => {
    const style = getComputedStyle(section)
    const probe = document.createElement('i')
    document.body.append(probe)
    probe.style.color = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
    const colour = getComputedStyle(probe).color
    probe.remove()
    const box = section.getBoundingClientRect()
    return { image: style.borderImageSource, filter: style.filter, left: box.left + scrollX, width: box.width, height: box.height, colour }
  }, token)
}

/** Each pixel of a one-pixel-wide or one-pixel-tall shot, as [r, g, b]. */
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

const worst = (a: number[][], b: number[][]) => Math.max(...a.map((p, i) => Math.max(...p.map((v, c) => Math.abs(v - b[i]![c]!)))))

for (const { id, side, colour, channel } of GLOWS) {
  test(`#${id} paints the board's blurred side glow from the page's ${side} edge, without a filter, within 2/255`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/')
    const drawn = await read(page, id, colour)
    expect(drawn.filter).toBe('none')
    // The image's area: the section and the column's margin on the glow's side, out to the page's edge.
    expect(drawn.left).toBe(OUTSET)
    const area = { width: drawn.width + OUTSET, height: drawn.height }
    // The ellipse: the board's grown by the pads, centred where the board's is, measured from the glow's side.
    const inset = BOARD.offset + BOARD.width / 2
    const centre = { x: side === 'left' ? inset : area.width - inset, y: BOARD.top + BOARD.height / 2 }
    const radii = { x: BOARD.width / 2 + PAD.x, y: BOARD.height / 2 + PAD.y }
    const at = side === 'left' ? `${inset}px` : `calc\\(100% - ${inset}px\\)`
    expect(drawn.image).toMatch(new RegExp(`^radial-gradient\\(${radii.x}px ${radii.y}px at ${at} ${centre.y}px, `))
    // And the live page paints it, out in the margin: on the glow's centre line 70 px in from its edge (past the
    // vignette, short of the column) the page is at least 8/255 stronger in the glow's own channel (green for Fog, blue for
    // dusk) than at the same point mirrored, where no glow is.
    await page.evaluate(top => window.scrollTo(0, top), (await page.locator(`section#${id}`).evaluate(el => el.getBoundingClientRect().top + scrollY)) - 100)
    const y = await page.locator(`section#${id}`).evaluate((el, cy) => Math.round(el.getBoundingClientRect().top + cy), centre.y)
    const [glow] = await pixels(page, { x: side === 'left' ? 70 : 1370, y, width: 1, height: 1 })
    const [none] = await pixels(page, { x: side === 'left' ? 1370 : 70, y, width: 1, height: 1 })
    expect(glow![channel]! - none![channel]!).toBeGreaterThanOrEqual(8)

    await page.setViewportSize({ width: Math.ceil(area.width), height: Math.ceil(2 * area.height) })
    await page.goto('about:blank')
    // A blank page of its own: the site's CSP refuses inline styles.
    await page.setContent(`<style>
      body { margin: 0; background: #000; }
      i { position: absolute; display: block; overflow: hidden; left: 0; width: ${area.width}px; height: ${area.height}px; }
      b { position: absolute; display: block; }
    </style>
    <i style="top: 0; background-image: ${drawn.image}"></i>
    <i style="top: ${area.height}px"><b style="${side}: ${BOARD.offset}px; top: ${BOARD.top}px; width: ${BOARD.width}px; height: ${BOARD.height}px;
      background: radial-gradient(closest-side, ${drawn.colour}, transparent); filter: blur(${BOARD.blur}px)"></b></i>`)
    const row = (top: number) => pixels(page, { x: 0, y: top + centre.y, width: Math.floor(area.width), height: 1 })
    const column = (top: number) => pixels(page, { x: Math.round(centre.x), y: top, width: 1, height: Math.floor(area.height) })
    expect(worst(await row(0), await row(area.height)), 'the horizontal centre line').toBeLessThanOrEqual(2)
    expect(worst(await column(0), await column(area.height)), 'the vertical centre line').toBeLessThanOrEqual(2)
  })
}

test('at 390 no section draws the side glow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  const images = await Promise.all(GLOWS.map(async glow => (await read(page, glow.id, glow.colour)).image))
  expect(images).toEqual(GLOWS.map(() => 'none'))
})

// The ghost section pins its stills only where it scrubs by scroll (plan ruling 17), which makes the section 900 px
// taller. Its glow is measured from the section's top, so pinned or not it is the same image at the same place.
async function ghostGlow(page: Page) {
  await page.goto('/')
  const drawn = await read(page, 'ghost', '--side-glow')
  const section = page.locator('section#ghost')
  await page.evaluate(top => window.scrollTo(0, top), (await section.evaluate(el => el.getBoundingClientRect().top + scrollY)) - 100)
  const y = await section.evaluate((el, cy) => Math.round(el.getBoundingClientRect().top + cy), BOARD.top + BOARD.height / 2)
  const [glow] = await pixels(page, { x: 70, y, width: 1, height: 1 })
  const [none] = await pixels(page, { x: 1370, y, width: 1, height: 1 })
  return { image: drawn.image, height: drawn.height, green: glow![1]! - none![1]! }
}

test('#ghost paints the same glow at the same place, pinned or not', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const pinned = await ghostGlow(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const still = await ghostGlow(page)
  expect(pinned.height - still.height).toBe(900)
  expect(still.image).toBe(pinned.image)
  expect(pinned.green).toBeGreaterThanOrEqual(8)
  expect(still.green).toBeGreaterThanOrEqual(8)
})

// Fix wave item 29: the image reaches out to the page's edge at every width from 1024, not a fixed 80 px: the column's
// margin is 48 px at 1280 and 320 px at 1920. Measured in the margin on the glow's centre line, 70 px in from the page's
// edge (past the vignette) or 10 px short of the column, the page is at least 4/255 stronger in the glow's channel than at
// the mirrored point, where no glow is (with the old 80 px outset, at 1920 the image started 240 px in).
for (const width of [1280, 1920]) {
  for (const { id, side, channel } of [GLOWS[0], GLOWS[2]]) {
    test(`at ${String(width)} #${id}'s glow reaches the page's ${side} edge`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/')
      const section = page.locator(`section#${id}`)
      const { margin, outset } = await section.evaluate((el, at) => {
        const box = el.getBoundingClientRect()
        const sides = getComputedStyle(el).borderImageOutset.split(' ')
        return {
          margin: at === 'left' ? box.left : document.documentElement.clientWidth - box.right,
          outset: parseFloat(sides[at === 'left' ? 3 : 1] ?? sides[0]!)
        }
      }, side)
      expect(outset).toBeCloseTo(margin, 0)
      await page.evaluate(top => window.scrollTo(0, top), (await section.evaluate(el => el.getBoundingClientRect().top + scrollY)) - 100)
      const y = await section.evaluate((el, cy) => Math.round(el.getBoundingClientRect().top + cy), BOARD.top + BOARD.height / 2)
      const right = await page.evaluate(() => document.documentElement.clientWidth)
      const x = Math.min(70, Math.floor(margin) - 10)
      const [glow] = await pixels(page, { x: side === 'left' ? x : right - x, y, width: 1, height: 1 })
      const [none] = await pixels(page, { x: side === 'left' ? right - x : x, y, width: 1, height: 1 })
      expect(glow![channel]! - none![channel]!).toBeGreaterThanOrEqual(4)
    })
  }
}
