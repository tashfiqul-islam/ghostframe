import { expect, test, type Page } from '@playwright/test'

// The hero's soft glows (D-hero, Page-1440-a, Page-390-a) are radial gradients the board blurs with a CSS filter. The
// page draws each as its blurred result instead, a larger box with stops that follow the blurred curve, so the
// compositor never re-blurs it each frame. Each glow's profile along its centre lines must match the board's own
// gradient run through the board's blur, rendered here in a blank page, within 2/255 per channel, and its box must be
// the board's grown by the blur's reach (the pads fitted with the stops, in tokens.css): the glows are faint, so at
// 2/255 the profile alone barely tells a blurred gradient from a sharp one.

interface Glow {
  name: string
  selector: string
  width: number
  /** The board's box and blur, and how far the drawn box grows past the board's on each side. */
  box: { width: number; height: number }
  pad: { x: number; y: number }
  /** Where the board puts its box on the stage (stage pixels: the board's, 96 px higher), and its turn, if any. */
  at?: { left: number; top: number; turn: number }
  blur: number
  /** The colour token the board's gradient starts from. */
  token: string
}

const WIDE: Glow[] = [
  {
    name: 'the cold glow',
    selector: '#top .glow.cold',
    width: 1440,
    box: { width: 900, height: 420 },
    pad: { x: 52, y: 32 },
    blur: 20,
    token: '--hero-glow-cold'
  },
  {
    name: 'the dusk glow',
    selector: '#top .glow.dusk',
    width: 1440,
    box: { width: 900, height: 400 },
    pad: { x: 67, y: 38 },
    blur: 24,
    token: '--hero-glow-dusk'
  },
  {
    name: 'the lens light',
    selector: '#top .lens-light',
    width: 1440,
    box: { width: 816, height: 668 },
    pad: { x: 16, y: 16 },
    blur: 10,
    token: '--lens-glow'
  },
  {
    name: "the left eye's glow",
    selector: '#top .eye-glow.left',
    width: 1440,
    box: { width: 190, height: 150 },
    pad: { x: 11, y: 10 },
    at: { left: 501, top: 187 - 96, turn: 14 },
    blur: 6,
    token: '--eye-glow'
  },
  {
    name: "the right eye's glow",
    selector: '#top .eye-glow.right',
    width: 1440,
    box: { width: 190, height: 150 },
    pad: { x: 11, y: 10 },
    at: { left: 749, top: 187 - 96, turn: -14 },
    blur: 6,
    token: '--eye-glow'
  }
]
const NARROW: Glow = {
  name: 'the 390 cold glow',
  selector: '#top .glow.cold',
  width: 390,
  box: { width: 560, height: 360 },
  pad: { x: 36, y: 29 },
  blur: 18,
  token: '--hero-glow-cold-phone'
}

/** The glow's drawn box and computed background, and the colour stops the board's gradient takes. */
async function read(page: Page, glow: Glow) {
  await page.setViewportSize({ width: glow.width, height: 900 })
  await page.goto('/')
  return page.locator(glow.selector).evaluate((el, token) => {
    const style = getComputedStyle(el)
    const root = getComputedStyle(document.documentElement)
    // A token as rgba(): the build may minify it to #rrggbbaa.
    const probe = document.createElement('i')
    document.body.append(probe)
    const rgba = (value: string) => {
      probe.style.color = value
      return getComputedStyle(probe).color
    }
    return {
      width: parseFloat(style.width),
      height: parseFloat(style.height),
      background: style.backgroundImage,
      left: parseFloat(style.left),
      top: parseFloat(style.top),
      transform: style.transform,
      filter: style.filter,
      colour: rgba(root.getPropertyValue(token).trim()),
      edge: token === '--eye-glow' ? rgba(root.getPropertyValue('--eye-glow-edge').trim()) : ''
    }
  }, glow.token)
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

/** The largest difference in any channel between two shots of the same line. */
const worst = (a: number[][], b: number[][]) => Math.max(...a.map((p, i) => Math.max(...p.map((v, c) => Math.abs(v - b[i]![c]!)))))

for (const glow of [...WIDE, NARROW]) {
  test(`${glow.name} draws the board's blur without a filter, within 2/255`, async ({ page }) => {
    const drawn = await read(page, glow)
    expect(drawn.filter).toBe('none')
    expect([drawn.width, drawn.height]).toEqual([glow.box.width + 2 * glow.pad.x, glow.box.height + 2 * glow.pad.y])
    if (glow.at) {
      // Grown about the board's box, so its centre stays where the board's was, turned as the board turns it.
      expect([drawn.left, drawn.top]).toEqual([glow.at.left - glow.pad.x, glow.at.top - glow.pad.y])
      const turn = (glow.at.turn * Math.PI) / 180
      const [a, b, c, d] = (drawn.transform.match(/-?[\d.e-]+/g) ?? []).map(Number)
      expect([a, b, c, d].map(v => Math.round(v! * 1000) / 1000)).toEqual(
        [Math.cos(turn), Math.sin(turn), -Math.sin(turn), Math.cos(turn)].map(v => Math.round(v * 1000) / 1000)
      )
    }
    // The board's gradient: the colour to transparent (the eyes' glow has a stop at 55% of its edge colour).
    const board = drawn.edge
      ? `radial-gradient(closest-side, ${drawn.colour}, ${drawn.edge} 55%, transparent)`
      : `radial-gradient(closest-side, ${drawn.colour}, transparent)`
    const { width, height } = drawn
    const gap = 40
    await page.setViewportSize({ width: Math.ceil(width) + 2 * gap, height: Math.ceil(2 * height) + 3 * gap })
    // A blank page of its own: the site's CSP refuses inline styles.
    await page.goto('about:blank')
    await page.setContent(`<style>
      body { margin: 0; background: #000; }
      i { position: absolute; display: block; }
    </style>
    <i id="drawn" style="left: ${gap}px; top: ${gap}px; width: ${width}px; height: ${height}px; background-image: ${drawn.background}"></i>
    <i id="board" style="left: ${gap + (width - glow.box.width) / 2}px; top: ${2 * gap + height + (height - glow.box.height) / 2}px;
      width: ${glow.box.width}px; height: ${glow.box.height}px; background: ${board}; filter: blur(${glow.blur}px)"></i>`)
    const row = (top: number) => pixels(page, { x: gap, y: Math.round(top + height / 2), width: Math.round(width), height: 1 })
    const column = (top: number) => pixels(page, { x: Math.round(gap + width / 2), y: top, width: 1, height: Math.round(height) })
    expect(worst(await row(gap), await row(2 * gap + height)), 'the horizontal centre line').toBeLessThanOrEqual(2)
    expect(worst(await column(gap), await column(Math.round(2 * gap + height))), 'the vertical centre line').toBeLessThanOrEqual(2)
  })
}

// Page-1440-a and Page-390-a set the command row `justify-content: space-between`: the copy button keeps the far end
// whatever the command's length, with or without the caret.
for (const [width, height] of [
  [1440, 900],
  [390, 844]
] as const) {
  test(`at ${width} the copy button sits at the command block's far end`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.goto('/')
    const ends = await page.locator('#top [data-command-block]').evaluate(block => {
      const button = block.querySelector('[data-copy]')
      if (!button) throw new Error('the command block has no copy button')
      const style = getComputedStyle(block)
      const inner = block.getBoundingClientRect().right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight)
      return [Math.round(button.getBoundingClientRect().right), Math.round(inner)]
    })
    expect(ends[0]).toBe(ends[1])
  })
}
