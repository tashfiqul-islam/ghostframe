import { expect, test, type Page } from '@playwright/test'

// The soft teal glow at the left of the anatomy and the Cockpit features (Page-1440-a, data-sec 1 and 3; the footer
// draws the same): radial-gradient(closest-side, Fog at 6%, transparent), 820 x 520, 260 px left of the page and 120 px
// down the section, blurred 30 px, clipped to the section. The page draws it as its blurred result, one gradient that
// the section paints behind its content (no element, no filter), its ellipse the board's grown by the blur's reach, and
// its profile along both centre lines within 2/255 of the board's gradient run through the board's blur. 390 draws none.

const BOARD = { left: -260, top: 120, width: 820, height: 520, blur: 30 }
const PAD = { x: 34, y: 30 }

/** The section's glow: its gradient, where the section sits on the page, and the glow colour as rgba(). */
async function read(page: Page, id: string) {
  return page.locator(`section#${id}`).evaluate(section => {
    const style = getComputedStyle(section)
    const probe = document.createElement('i')
    document.body.append(probe)
    probe.style.color = getComputedStyle(document.documentElement).getPropertyValue('--side-glow').trim()
    const colour = getComputedStyle(probe).color
    probe.remove()
    const box = section.getBoundingClientRect()
    return { image: style.borderImageSource, filter: style.filter, left: box.left + scrollX, width: box.width, height: box.height, colour }
  })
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

for (const id of ['anatomy', 'cockpit']) {
  test(`#${id} paints the board's blurred side glow from the page's left edge, without a filter, within 2/255`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/')
    const drawn = await read(page, id)
    expect(drawn.filter).toBe('none')
    // The ellipse: the board's grown by the pads, centred where the board's is, measured from the page's left edge.
    const centre = { x: BOARD.left + BOARD.width / 2, y: BOARD.top + BOARD.height / 2 }
    const radii = { x: BOARD.width / 2 + PAD.x, y: BOARD.height / 2 + PAD.y }
    expect(drawn.image).toMatch(new RegExp(`^radial-gradient\\(${radii.x}px ${radii.y}px at ${centre.x}px ${centre.y}px, `))
    // The image's area starts at the page's left edge, the column's 80 px to the left of the section.
    const area = { width: drawn.left + drawn.width, height: drawn.height }
    expect(drawn.left).toBe(80)
    // And the live page paints it, out in the margin: on the glow's centre line at x 70 (past the vignette, short of the
    // column) the page is about 10/255 greener than at x 1370, the same point mirrored, where no glow is.
    await page.evaluate(top => window.scrollTo(0, top), (await page.locator(`section#${id}`).evaluate(el => el.getBoundingClientRect().top + scrollY)) - 100)
    const y = await page.locator(`section#${id}`).evaluate((el, cy) => Math.round(el.getBoundingClientRect().top + cy), centre.y)
    const [left] = await pixels(page, { x: 70, y, width: 1, height: 1 })
    const [right] = await pixels(page, { x: 1370, y, width: 1, height: 1 })
    expect(left![1]! - right![1]!).toBeGreaterThanOrEqual(8)

    await page.setViewportSize({ width: Math.ceil(area.width), height: Math.ceil(2 * area.height) })
    await page.goto('about:blank')
    // A blank page of its own: the site's CSP refuses inline styles.
    await page.setContent(`<style>
      body { margin: 0; background: #000; }
      i { position: absolute; display: block; overflow: hidden; left: 0; width: ${area.width}px; height: ${area.height}px; }
      b { position: absolute; display: block; }
    </style>
    <i style="top: 0; background-image: ${drawn.image}"></i>
    <i style="top: ${area.height}px"><b style="left: ${BOARD.left}px; top: ${BOARD.top}px; width: ${BOARD.width}px; height: ${BOARD.height}px;
      background: radial-gradient(closest-side, ${drawn.colour}, transparent); filter: blur(${BOARD.blur}px)"></b></i>`)
    const row = (top: number) => pixels(page, { x: 0, y: top + centre.y, width: Math.floor(area.width), height: 1 })
    const column = (top: number) => pixels(page, { x: centre.x, y: top, width: 1, height: Math.floor(area.height) })
    expect(worst(await row(0), await row(area.height)), 'the horizontal centre line').toBeLessThanOrEqual(2)
    expect(worst(await column(0), await column(area.height)), 'the vertical centre line').toBeLessThanOrEqual(2)
  })
}

test('at 390 no section draws the side glow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  expect([(await read(page, 'anatomy')).image, (await read(page, 'cockpit')).image]).toEqual(['none', 'none'])
})
