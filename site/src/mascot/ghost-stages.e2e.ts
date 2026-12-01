import { expect, test, type Page } from '@playwright/test'
import { words } from '../content/words'
import { rowRange } from '../page/title-block'

// The ghost section (GLOSSARY: ghost; Page-1440-b data-sec 5, Page-390-b; Motion: mascot to ghost; plan rulings 6 and
// 17): the three stills as the board draws them, 956 px at 1440, wherever the pin cannot run; with scroll timelines,
// JavaScript and no-preference, the section pins about 900 px of scroll while the stills crossfade in turn.
const { ghost } = words
const section = (page: Page) => page.locator('section#ghost')
const art = (page: Page, stage: string) => section(page).locator(`[data-still="${stage}"] [data-art]`)
const STAGES = ['vector', 'text', 'ghost'] as const
const BOARD_HEIGHT = 956
const PIN = 900

/** Each still's art opacity, as the browser draws it now, to two places (a scroll position is a whole pixel). */
const opacities = (page: Page) =>
  section(page).evaluate(el =>
    Object.fromEntries(
      [...el.querySelectorAll('[data-still]')].map(stage => [
        stage.getAttribute('data-still'),
        Math.round(Number(getComputedStyle(stage.querySelector('[data-art]')!).opacity) * 100) / 100
      ])
    )
  )

/** Scrolls the page to `y` and waits two frames, so the scroll timeline has drawn there. */
async function scrollPage(page: Page, y: number) {
  await page.evaluate(
    async to =>
      new Promise<void>(resolve => {
        window.scrollTo(0, to)
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      }),
    y
  )
}

/** A browser without scroll timelines (Firefox, Safari before 26): the section's stylesheet asks for one it lacks. */
async function withoutScrollTimelines(page: Page) {
  await page.route('**/_astro/ghost.*.css', async route => {
    const response = await route.fetch()
    const css = await response.text()
    const lacking = css.replaceAll(/animation-timeline:\s*view\(\)/g, 'animation-timeline:no-such-timeline()')
    if (lacking === css) throw new Error('the ghost stylesheet has no @supports (animation-timeline: view()) to take away')
    await route.fulfill({ response, body: lacking })
  })
}

async function expectTheThreeStills(page: Page) {
  const stages = section(page).locator('[data-still]')
  await expect(stages).toHaveCount(3)
  await Promise.all([
    ...ghost.stages.flatMap((stage, i) => [
      expect(stages.nth(i)).toContainText(stage.name),
      expect(stages.nth(i)).toContainText(typeof stage.size === 'string' ? stage.size : stage.size.text)
    ]),
    ...ghost.arrows.map(arrow => expect(section(page).getByText(arrow, { exact: true })).toBeVisible())
  ])
  await expect(section(page).locator('canvas[data-field]')).toHaveAttribute('data-field-ready', '1')
  await expect.poll(() => opacities(page)).toEqual({ vector: 1, text: 1, ghost: 1 })
}

test.describe('the ghost section at 1440', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('without scroll timelines the three stills show, 956 px', async ({ page }) => {
    await withoutScrollTimelines(page)
    await page.goto('/')
    await section(page).scrollIntoViewIfNeeded()
    await expectTheThreeStills(page)
    expect((await section(page).boundingBox())?.height).toBeCloseTo(BOARD_HEIGHT, 0)
  })

  test('with them the section pins about 900 px and crossfades', async ({ page }) => {
    await page.goto('/')
    expect(await page.evaluate(() => CSS.supports('animation-timeline: view()'))).toBe(true)
    expect((await section(page).boundingBox())?.height).toBeCloseTo(BOARD_HEIGHT + PIN, 0)
    const pin = section(page).locator('[data-pin]')
    await section(page).scrollIntoViewIfNeeded()
    await expect(section(page).locator('canvas[data-field]')).toHaveAttribute('data-field-ready', '1')
    // Entered and risen into place: until then its content stands 8 px low.
    await expect(section(page)).toHaveAttribute('data-entered', 'view')
    await section(page).evaluate(el =>
      Promise.all(
        el
          .getAnimations({ subtree: true })
          .filter(a => a instanceof CSSTransition)
          .map(a => a.finished)
      )
    )
    // Where the pin starts, measured from the page's top, where nothing sticks: the first whole-pixel scroll that brings
    // its top to the sticky line.
    await scrollPage(page, 0)
    const start = await pin.evaluate(el => Math.ceil(el.getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle(el).top)))
    // The pin's top and the stills' opacities a share of the way through the pin.
    const at = async (share: number) => {
      await scrollPage(page, start + share * PIN)
      return { top: (await pin.boundingBox())!.y, seen: await opacities(page) }
    }
    const readings = [await at(0), await at(0.5), await at(1)]
    const tops = readings.map(r => r.top)
    const seen = readings.map(r => r.seen)
    // Pinned: the stills hold still while 900 px of scroll passes (within the pixel the start was rounded up by).
    const sticky = await pin.evaluate(el => parseFloat(getComputedStyle(el).top))
    for (const top of tops) expect(Math.abs(top - sticky)).toBeLessThan(1)
    // The vector, then the glyphs as the vector fades, then the six cells as the glyphs thin.
    const off = Number(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--state-off')))
    expect(seen).toEqual([
      { vector: 1, text: 0, ghost: 0 },
      { vector: off, text: 1, ghost: 0 },
      { vector: off, text: off, ghost: 1 }
    ])
    // Past the pin it scrolls on.
    await scrollPage(page, start + PIN + 200)
    expect(Math.abs((await pin.boundingBox())!.y - (sticky - 200))).toBeLessThan(1)
  })

  test('under reduced motion no animation runs at load, and the stages crossfade on enter', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    expect(await page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length)).toBe(0)
    expect((await section(page).boundingBox())?.height).toBeCloseTo(BOARD_HEIGHT, 0)
    // Waiting for the section: the vector shows, the glyphs and the cells are still to come.
    expect(await opacities(page)).toEqual({ vector: 1, text: 0, ghost: 0 })
    // Every animation and transition that starts inside a still from here on.
    await section(page).evaluate(el => {
      const seen: string[] = []
      Object.assign(el, { stillMotion: seen })
      for (const type of ['transitionrun', 'animationstart'])
        el.addEventListener(type, event => {
          if (!(event.target instanceof Element)) return
          const stage = event.target.closest('[data-still]')?.getAttribute('data-still')
          const what =
            event instanceof TransitionEvent
              ? `transition ${event.propertyName}`
              : event instanceof AnimationEvent
                ? `animation ${event.animationName}`
                : event.type
          if (stage) seen.push(`${stage}: ${what}`)
        })
    })
    await section(page).scrollIntoViewIfNeeded()
    await expect(section(page)).toHaveAttribute('data-entered', 'view')
    await expectTheThreeStills(page)
    // A crossfade, opacity only, on each still that comes in; no scroll timeline runs.
    const motion = await section(page).evaluate(el => ('stillMotion' in el && Array.isArray(el.stillMotion) ? el.stillMotion.map(String) : []))
    expect(motion.toSorted()).toEqual(['ghost: transition opacity', 'text: transition opacity'])
  })

  test('without JavaScript the three stills show, 956 px', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1440, height: 900 } })
    const page = await context.newPage()
    await page.goto('/')
    expect((await section(page).boundingBox())?.height).toBeCloseTo(BOARD_HEIGHT, 0)
    await Promise.all(STAGES.map(stage => expect(art(page, stage)).toHaveCSS('opacity', '1')))
    // Nothing paints the glyph still, so it names no image (plan ruling 14: no PNG).
    const canvas = section(page).locator('canvas[data-field]')
    await expect(canvas).toHaveAttribute('aria-hidden', 'true')
    await expect(canvas).not.toHaveAttribute('role')
    await context.close()
  })

  test('the glyph still names its image once painted', async ({ page }) => {
    await page.goto('/')
    await section(page).scrollIntoViewIfNeeded()
    const canvas = section(page).locator('canvas[data-field]')
    await expect(canvas).toHaveAttribute('data-field-ready', '1')
    await expect(canvas).not.toHaveAttribute('aria-hidden')
    await expect(section(page).getByRole('img', { name: ghost.stages[1]!.art })).toBeVisible()
  })

  test('at 1024 the status line keeps every tile whole', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 768 })
    await page.goto('/')
    await section(page).scrollIntoViewIfNeeded()
    const tiles = section(page).locator('[data-status-rail] [data-tile]')
    await expect(tiles).toHaveCount(3)
    const overflow = await tiles.evaluateAll(list => list.map(tile => tile.scrollWidth - tile.clientWidth))
    expect(overflow).toEqual([0, 0, 0])
  })

  test('the title-block ranges are measured', async ({ page }) => {
    await page.goto('/')
    const block = section(page).locator('[data-title-block]')
    await expect(block).toContainText(`${words.titleBlock.file} 05 · ${ghost.name} · ${ghost.count.text}`)
    await expect(block).toHaveAttribute('data-measured', '')
    const [from, to] = await section(page).evaluate(el => {
      const box = el.getBoundingClientRect()
      return [Math.floor((box.top + scrollY) / 16), Math.floor((box.bottom + scrollY) / 16)]
    })
    // The pin's 900 px are the section's own rows: about 56 more than the board's 59.
    if (from === undefined || to === undefined) throw new Error('the section has no row range')
    expect(to - from).toBeGreaterThan(110)
    await expect(block.locator('[data-rows]')).toHaveText(rowRange(from, to))
  })
})

// The pinned block runs from the sticky line (96 px) to the status line's foot (about 858 px at 1440): it pins only in a
// window tall enough to hold it whole, never with its foot frozen past the fold.
test.describe('the ghost section in a short window', () => {
  test.use({ viewport: { width: 1440, height: 790 } })

  test('at 1440 x 790 it never pins, and the status line shows whole', async ({ page }) => {
    await page.goto('/')
    await expect(section(page).locator('[data-pin]')).toHaveCSS('position', 'static')
    expect((await section(page).boundingBox())?.height).toBeCloseTo(BOARD_HEIGHT, 0)
    const rail = section(page).locator('[data-status-rail]')
    await rail.scrollIntoViewIfNeeded()
    const box = (await rail.boundingBox())!
    expect(box.y).toBeGreaterThanOrEqual(0)
    expect(box.y + box.height).toBeLessThanOrEqual(790)
  })
})

test.describe('the ghost section in the shortest window it pins in', () => {
  test.use({ viewport: { width: 1440, height: 870 } })

  test('at 1440 x 870 it pins with the status line whole inside the window', async ({ page }) => {
    await page.goto('/')
    await expect(section(page).locator('[data-pin]')).toHaveCSS('position', 'sticky')
    const pin = section(page).locator('[data-pin]')
    const start = await pin.evaluate(el => Math.ceil(el.getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle(el).top)))
    await scrollPage(page, start + PIN / 2)
    const rail = (await section(page).locator('[data-status-rail]').boundingBox())!
    expect(rail.y + rail.height).toBeLessThanOrEqual(870)
  })
})

test.describe('the ghost section at 390', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('draws the three stills in a row with no arrows and the short sizes, and never pins', async ({ page }) => {
    await page.goto('/')
    await section(page).scrollIntoViewIfNeeded()
    const stages = section(page).locator('[data-still]')
    await Promise.all([
      ...ghost.stages.map((stage, i) => expect(stages.nth(i)).toContainText(typeof stage.size === 'string' ? stage.size : stage.size.short)),
      ...ghost.arrows.map(arrow => expect(section(page).getByText(arrow, { exact: true })).toBeHidden())
    ])
    await expect(section(page).locator('[data-pin]')).toHaveCSS('position', 'static')
    await expect.poll(() => opacities(page)).toEqual({ vector: 1, text: 1, ghost: 1 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  })
})

// Fix wave item 19: at 390 the glyph still is as bright as Page-390-b's: the board's still, measured in its reference
// render at 390 (field-phosphor.png under brightness(1.9), 110 x 136), averages 23.0 luminance over its box, Obsidian
// included; the site's painted canvas must average the same, within 1.
test('at 390 the glyph still is as bright as the board draws it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  const canvas = page.locator('#ghost canvas[data-field]')
  await canvas.scrollIntoViewIfNeeded()
  await expect(canvas).toHaveAttribute('role', 'img')
  await expect(page.locator('section#ghost')).toHaveAttribute('data-entered', 'view')
  await page.locator('section#ghost').evaluate(el =>
    Promise.all(
      el
        .getAnimations({ subtree: true })
        .filter(a => a instanceof CSSTransition)
        .map(a => a.finished)
    )
  )
  const png = (await canvas.screenshot()).toString('base64')
  const mean = await page.evaluate(async b64 => {
    const img = new Image()
    img.src = `data:image/png;base64,${b64}`
    await img.decode()
    const c = document.createElement('canvas')
    c.width = img.width
    c.height = img.height
    const x = c.getContext('2d')!
    x.drawImage(img, 0, 0)
    const d = x.getImageData(0, 0, img.width, img.height).data
    let sum = 0
    for (let i = 0; i < d.length; i += 4) sum += 0.2126 * d[i]! + 0.7152 * d[i + 1]! + 0.0722 * d[i + 2]!
    return sum / (d.length / 4)
  }, png)
  expect(Math.abs(mean - 23.0)).toBeLessThanOrEqual(1)
})
