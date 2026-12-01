import { expect, test, type Page } from '@playwright/test'

import { siteData } from '#build/site-data/site-data'
import { words } from '../content/words'

const { notFound, nav } = words
const { repository } = siteData().facts

const found = (page: Page) => page.getByRole('link', { name: notFound.found })
const readout = (page: Page) => page.locator('[data-frame-readout]')
const narrowReadout = (page: Page) => page.locator('[data-frame-readout-narrow]')

/**
 * Moves the pointer to a point of the NotFound artboard (1440 x 900). The stage starts under the nav band, 96 px down
 * the artboard, and is scaled by k = width / 1440 below 1440.
 */
async function pointAt(page: Page, x: number, y: number): Promise<void> {
  const stage = await page.locator('[data-search-stage]').boundingBox()
  if (!stage) throw new Error('the 404 has no search stage')
  const k = stage.width / 1440
  await page.mouse.move(stage.x + x * k, stage.y + (y - 96) * k)
}

/**
 * Moves the pointer to a point of the 404's 390 stage (below 1024), in its own pixels: there is no 390 board, so the
 * stage is the 390 hero frame's 36 x 14 cells hunting a ghost lower down a 48 x 32 cell grid, drawn at full size.
 */
async function pointAtNarrow(page: Page, x: number, y: number): Promise<void> {
  const stage = await page.locator('[data-search-stage]').boundingBox()
  if (!stage) throw new Error('the 404 has no search stage')
  await page.mouse.move(stage.x + x, stage.y + y)
}

/** The 390 stage's ghost, at its centre: the frame centres on the pointer, so this finds it. */
const NARROW_GHOST = { x: 288, y: 390 }

/** Checks the frame's corner marks lie inside the visible stage (the stage clipped by its window), once it settles. */
async function frameInside(page: Page): Promise<void> {
  // Wait out the frame's eased move: its transitions end.
  await page.locator('[data-search-stage] .lens').evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)))
  const { frame, visible } = await page.evaluate(() => {
    const [tl, br, stage, fit] = ['[data-search-stage] .corner.tl', '[data-search-stage] .corner.br', '[data-search-stage]', '[data-search-board] .fit'].map(
      sel => {
        const el = document.querySelector(sel)
        if (!el) throw new Error(`no ${sel}`)
        return el.getBoundingClientRect()
      }
    )
    if (!tl || !br || !stage || !fit) throw new Error('the 404 has no frame corners or stage')
    return {
      frame: { left: tl.left, top: tl.top, right: br.right, bottom: br.bottom },
      visible: { left: Math.max(stage.left, fit.left), top: stage.top, right: Math.min(stage.right, fit.right), bottom: stage.bottom }
    }
  })
  expect(frame.left).toBeGreaterThanOrEqual(visible.left)
  expect(frame.right).toBeLessThanOrEqual(visible.right)
  expect(frame.top).toBeGreaterThanOrEqual(visible.top)
  expect(frame.bottom).toBeLessThanOrEqual(visible.bottom)
}

const readoutOf = (col: number, row: number) => notFound.readout.replace('{col}', String(col)).replace('{row}', String(row))

test.describe('the search frame', () => {
  for (const width of [1440, 1280]) {
    test(`at ${width} reveals the link once it covers the ghost, and hides it again`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/404.html')
      // At rest (the artboard's 816, 224) the frame stops short of the ghost.
      await expect(readout(page)).toHaveText(readoutOf(102, 14))
      await expect(found(page)).toBeHidden()
      await expect(page.locator('[data-found-link]')).toHaveAttribute('tabindex', '-1')

      // Frame at (936, 144): the pointer sits 208 px right of and 160 px below the frame's corner.
      await pointAt(page, 1144, 304)
      await expect(readout(page)).toHaveText(readoutOf(117, 9))
      await expect(found(page)).toBeVisible()
      await expect(found(page)).toHaveAttribute('tabindex', '0')
      await expect(found(page)).toHaveAttribute('href', '/')

      // Frame clamped to (192, 448), far left of the ghost.
      await pointAt(page, 400, 700)
      await expect(readout(page)).toHaveText(readoutOf(24, 28))
      await expect(found(page)).toBeHidden()
      await expect(page.locator('[data-found-link]')).toHaveAttribute('tabindex', '-1')
    })
  }

  test('at 1440 the pointer leaving the board returns the frame to rest', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/404.html')
    await pointAt(page, 1144, 304)
    await expect(found(page)).toBeVisible()
    // Up into the nav, off the board.
    await page.mouse.move(720, 40)
    await expect(readout(page)).toHaveText(readoutOf(102, 14))
    await expect(found(page)).toBeHidden()
  })

  test.describe('on a touch screen', () => {
    test.use({ hasTouch: true })
    test('at 1280 follows a touch, and a lifting finger leaves the frame where it found the ghost', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 900 })
      await page.goto('/404.html')
      await expect(readout(page)).toHaveText(readoutOf(102, 14))
      const stage = await page.locator('[data-search-stage]').boundingBox()
      if (!stage) throw new Error('the 404 has no search stage')
      const k = stage.width / 1440
      const touch = { pointerType: 'touch', bubbles: true, clientX: stage.x + 1144 * k, clientY: stage.y + (304 - 96) * k }
      const board = page.locator('[data-search-board]')
      await board.dispatchEvent('pointermove', touch)
      await expect(readout(page)).toHaveText(readoutOf(117, 9))
      await expect(found(page)).toBeVisible()
      await board.dispatchEvent('pointerleave', touch)
      await expect(readout(page)).toHaveText(readoutOf(117, 9))
      await expect(found(page)).toBeVisible()
    })
  })

  for (const width of [390, 768]) {
    test(`at ${width} the found link is a full-size target, focusable once found`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/404.html')
      await expect(found(page)).toBeHidden()
      // Scroll first: a scroll under a still mouse moves the frame too, and focus would scroll the link into view.
      await page.locator('[data-found-link]').evaluate(link => link.scrollIntoView({ block: 'center' }))
      await pointAtNarrow(page, NARROW_GHOST.x, NARROW_GHOST.y)
      await expect(found(page)).toBeVisible()
      await expect(found(page)).toHaveAttribute('tabindex', '0')
      const box = await found(page).boundingBox()
      if (!box) throw new Error('the found link has no box')
      expect(box.width).toBeGreaterThanOrEqual(44)
      expect(box.height).toBeGreaterThanOrEqual(44)
      await found(page).focus()
      await expect(found(page)).toBeFocused()
    })
  }

  test.describe('at 390 the 404 draws a real layout', () => {
    test.use({ viewport: { width: 390, height: 844 } })

    test('with no stage scaled down and no text under 11 px', async ({ page }) => {
      await page.goto('/404.html')
      const scaled = await page.locator('[data-search-board]').evaluate(board =>
        [board, ...board.querySelectorAll('*')].flatMap(el => {
          const { transform, scale } = getComputedStyle(el)
          const m = transform === 'none' ? null : new DOMMatrixReadOnly(transform)
          const sx = m ? Math.hypot(m.a, m.b) : 1
          const sy = m ? Math.hypot(m.c, m.d) : 1
          const s = scale === 'none' ? 1 : Number(scale.split(' ')[0])
          return sx < 1 || sy < 1 || s < 1 ? [`${el.tagName.toLowerCase()}.${el.className}: ${transform} ${scale}`] : []
        })
      )
      expect(scaled).toEqual([])
      // Every drawn text node on the page, nav and status rail included, but the shared footer: Page-390-b draws its
      // headings and caption at 10 px and its switch at 10.5 px, and the landing page's footer holds to that board.
      const texts = await page.evaluate(() => {
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
        const list: { text: string; size: number; footer: boolean }[] = []
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const parent = node.parentElement
          if (!parent || !node.textContent?.trim() || !parent.checkVisibility({ visibilityProperty: true })) continue
          if (parent.closest('script, style, .sr-only')) continue
          const size = parseFloat(getComputedStyle(parent).fontSize)
          list.push({ text: node.textContent.trim(), size, footer: parent.closest('footer') !== null })
        }
        return list
      })
      const page404 = texts.filter(t => !t.footer)
      expect(page404.length).toBeGreaterThan(10)
      expect(page404.filter(t => t.size < 11)).toEqual([])
    })

    test('a frame of 36 x 14 cells that starts on the ghost under reduced motion', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto('/404.html')
      const frame = await page.locator('[data-search-stage] .frame').boundingBox()
      const ghost = await page.locator('[data-search-stage] .inner > .ghost').boundingBox()
      if (!frame || !ghost) throw new Error('the 390 stage has no frame or ghost')
      expect({ width: frame.width, height: frame.height }).toEqual({ width: 36 * 8, height: 14 * 16 })
      expect(frame.x <= ghost.x && frame.y <= ghost.y).toBe(true)
      expect(frame.x + frame.width >= ghost.x + ghost.width && frame.y + frame.height >= ghost.y + ghost.height).toBe(true)
      await expect(narrowReadout(page)).toHaveText(readoutOf(6, 14))
      await expect(found(page)).toBeVisible()
    })

    test('the found link a 44 px row across the column', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto('/404.html')
      const box = await found(page).boundingBox()
      if (!box) throw new Error('the found link has no box')
      expect({ width: box.width, height: box.height }).toEqual({ width: 350, height: 44 })
    })

    test('rests the frame above the ghost, and a pointer on the ghost finds it', async ({ page }) => {
      await page.goto('/404.html')
      await expect(narrowReadout(page)).toHaveText(readoutOf(6, 2))
      await expect(found(page)).toBeHidden()
      await page.locator('[data-search-stage]').evaluate(stage => stage.scrollIntoView({ block: 'center' }))
      await pointAtNarrow(page, NARROW_GHOST.x, NARROW_GHOST.y)
      await expect(narrowReadout(page)).toHaveText(readoutOf(11, 16))
      await expect(found(page)).toBeVisible()
    })

    test.describe('on a touch screen', () => {
      test.use({ hasTouch: true })
      test('a tap on the ghost places the frame there, found', async ({ page }) => {
        await page.goto('/404.html')
        const stage = await page.locator('[data-search-stage]').boundingBox()
        if (!stage) throw new Error('the 404 has no search stage')
        const touch = { pointerType: 'touch', bubbles: true, clientX: stage.x + NARROW_GHOST.x, clientY: stage.y + NARROW_GHOST.y }
        await page.locator('[data-search-board]').dispatchEvent('pointerdown', touch)
        await expect(narrowReadout(page)).toHaveText(readoutOf(11, 16))
        await expect(found(page)).toBeVisible()
      })
    })

    test.describe('without JavaScript', () => {
      test.use({ javaScriptEnabled: false })
      test('shows the frame on the ghost, found, with the exits', async ({ page }) => {
        await page.goto('/404.html')
        await expect(narrowReadout(page)).toHaveText(readoutOf(6, 14))
        await expect(found(page)).toBeVisible()
        await expect(page.getByRole('main').getByRole('list', { name: notFound.exits }).getByRole('link')).toHaveCount(4)
      })
    })
  })

  test('crossing --bp-narrow swaps the stage geometry, both ways', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 900 })
    await page.goto('/404.html')
    await expect(readout(page)).toHaveText(readoutOf(102, 14))
    await page.setViewportSize({ width: 1023, height: 900 })
    await expect(narrowReadout(page)).toHaveText(readoutOf(6, 2))
    // The frame jumps to the new geometry: nothing slides it from the old one's coordinates (fix wave item 10).
    expect(await page.locator('[data-search-stage] .lens').evaluate(el => el.getAnimations().length)).toBe(0)
    const frame = await page.locator('[data-search-stage] .frame').boundingBox()
    expect({ width: frame?.width, height: frame?.height }).toEqual({ width: 288, height: 224 })
    await page.setViewportSize({ width: 1024, height: 900 })
    await expect(readout(page)).toHaveText(readoutOf(102, 14))
  })

  test('takes its breakpoint from --bp-narrow, and fails loudly without it', async ({ page }) => {
    // 'interactive' comes after parsing and before the page's module scripts run.
    await page.addInitScript(() =>
      document.addEventListener('readystatechange', () => {
        if (document.readyState === 'interactive') document.documentElement.style.setProperty('--bp-narrow', 'initial')
      })
    )
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto('/404.html')
    await expect.poll(() => errors.join('\n')).toContain('--bp-narrow')
  })

  // Widths with no board: the 390 layout from 1023 down to the narrowest phone.
  for (const width of [1023, 768, 320]) {
    test.describe(`at ${width} the 404 holds its layout`, () => {
      test.use({ viewport: { width, height: 900 } })

      test('with no sideways scroll, the found row in the column and no stage text under 11 px', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' })
        await page.goto('/404.html')
        const layout = await page.evaluate(() => {
          const [column, stageBox, fit, foundRow] = ['[data-search-board] .copy', '[data-search-stage]', '[data-search-board] .fit', '[data-found-link]'].map(
            sel => {
              const el = document.querySelector(sel)
              if (!el) throw new Error(`no ${sel}`)
              const r = el.getBoundingClientRect()
              return { left: r.left, right: r.right }
            }
          )
          const stage = document.querySelector('[data-search-stage]')
          if (!stage || !column || !stageBox || !fit || !foundRow) throw new Error('no stage')
          const walker = document.createTreeWalker(stage, NodeFilter.SHOW_TEXT)
          const small: string[] = []
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            const parent = node.parentElement
            if (!parent || !node.textContent?.trim() || !parent.checkVisibility()) continue
            if (parseFloat(getComputedStyle(parent).fontSize) < 11) small.push(node.textContent.trim())
          }
          return {
            scroll: document.documentElement.scrollWidth,
            inner: window.innerWidth,
            column,
            stage: stageBox,
            fit,
            found: foundRow,
            small
          }
        })
        expect(layout.scroll).toBeLessThanOrEqual(layout.inner)
        expect(layout.found).toEqual(layout.column)
        expect(layout.small).toEqual([])
        // The stage sits in the column where it fits (a 384 px stage in a 560 px column); on a phone narrower than the
        // stage it is drawn full-bleed and the page's edge clips it evenly, never past the window.
        if (layout.stage.right - layout.stage.left <= layout.column.right - layout.column.left) {
          expect(layout.stage.left).toBeGreaterThanOrEqual(layout.column.left)
          expect(layout.stage.right).toBeLessThanOrEqual(layout.column.right)
        } else {
          expect(layout.fit).toEqual({ left: 0, right: layout.inner })
        }
      })
    })
  }

  test.describe('at 320 the frame never clips', () => {
    test.use({ viewport: { width: 320, height: 900 } })

    test('found, under reduced motion', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto('/404.html')
      await frameInside(page)
    })

    test('at rest, at every clamp corner, and on the ghost', async ({ page }) => {
      await page.goto('/404.html')
      await page.locator('[data-search-stage]').evaluate(stage => stage.scrollIntoView({ block: 'center' }))
      await frameInside(page)
      const stage = await page.locator('[data-search-stage]').boundingBox()
      if (!stage) throw new Error('the 404 has no search stage')
      const corners: [number, number][] = [
        [0, 0],
        [319, 0],
        [0, stage.height - 1],
        [319, stage.height - 1]
      ]
      // One after another: each move must settle before the next.
      await corners.reduce<Promise<void>>((done, [x, y]) => done.then(() => page.mouse.move(x, stage.y + y)).then(() => frameInside(page)), Promise.resolve())
      await pointAtNarrow(page, NARROW_GHOST.x, NARROW_GHOST.y)
      await expect(found(page)).toBeVisible()
      await frameInside(page)
    })
  })

  test('under reduced motion starts on the ghost, found, and stays there', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/404.html')
    await expect(readout(page)).toHaveText(readoutOf(117, 9))
    await expect(found(page)).toBeVisible()
    await expect(found(page)).toHaveAttribute('tabindex', '0')
    await pointAt(page, 400, 700)
    await expect(readout(page)).toHaveText(readoutOf(117, 9))
    await expect(found(page)).toBeVisible()
  })

  test.describe('without JavaScript', () => {
    test.use({ javaScriptEnabled: false })
    test('starts on the ghost, found, with the link focusable', async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto('/404.html')
      await expect(readout(page)).toHaveText(readoutOf(117, 9))
      await expect(found(page)).toBeVisible()
      await expect(found(page)).toHaveAttribute('tabindex', '0')
    })
  })
})

test.describe('the 404', () => {
  for (const width of [1440, 390]) {
    test(`at ${width} always offers the four exits`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/404.html')
      const exits = page.getByRole('main').getByRole('list', { name: notFound.exits })
      const releases = nav.links.find(link => link.key === 'releases')
      if (!releases?.long) throw new Error('the nav has no release notes link')
      const expected: [string, string][] = [
        [notFound.home, '/'],
        [nav.install.label, nav.install.href],
        [releases.long, releases.href],
        [nav.sourceShort, repository]
      ]
      await Promise.all(expected.map(([name, href]) => expect(exits.getByRole('link', { name, exact: true })).toHaveAttribute('href', href)))
      await expect(exits.getByRole('link')).toHaveCount(4)
    })
  }

  test('draws neither page overlay', async ({ page }) => {
    await page.goto('/404.html')
    await expect(page.locator('[data-fx]')).toHaveCount(0)
    await page.goto('/')
    await expect(page.locator('[data-fx]')).toHaveCount(1)
  })

  test('at 1440 numbers its stage rows 5 to 40 at x = 56 as the NotFound board does, with no page row ruler or edge lines', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/404.html')
    await expect(page.locator('[data-ruler="row"]')).toHaveCount(0)
    await expect(page.locator('[data-edge-lines]')).toHaveCount(0)
    const stage = await page.locator('[data-search-stage]').boundingBox()
    if (!stage) throw new Error('the 404 has no search stage')
    const numerals = await page.locator('[data-stage-rows] i').evaluateAll(list =>
      list.map(i => {
        const r = i.getBoundingClientRect()
        return { text: i.textContent, x: r.x, y: r.y, width: r.width, height: r.height, align: getComputedStyle(i).textAlign }
      })
    )
    // The board's numerals: 16 px boxes, right-aligned, at x 56 and y 178 + 80 n (the stage starts 96 px down).
    const expected = Array.from({ length: 8 }, (_, n) => ({
      text: String(5 * (n + 1)),
      x: stage.x + 56,
      y: stage.y + 82 + 80 * n,
      width: 16,
      height: 13,
      align: 'right'
    }))
    expect(numerals).toEqual(expected)
    await page.goto('/')
    await expect(page.locator('[data-ruler="row"]')).toHaveCount(1)
  })

  test('says what happened in the terminal line and the text', async ({ page }) => {
    await page.goto('/404.html')
    const main = page.getByRole('main')
    await expect(main.getByText(notFound.command)).toBeVisible()
    await expect(main.getByText(notFound.error)).toBeVisible()
    await expect(main.getByText(notFound.text)).toBeVisible()
  })
})
