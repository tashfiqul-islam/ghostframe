import { AxeBuilder } from '@axe-core/playwright'
import { expect, test, type Locator, type Page } from '@playwright/test'

import { siteData } from '#build/site-data/site-data'
import { samples } from '../content/session'
import { words } from '../content/words'

// The status line section (Page-1440-a, Page-390-a, data-sec 4; HANDOFF 7.2; Motion "eye state"): a native range,
// "Context usage", drives one number. At facts.eyeThresholds.busy and .hot the numeral, the context tile's edge and
// surface, its frame corners and the lit ghost and mascot change together, colours only, over 240 ms with `ease`.

const { busy, hot } = siteData().facts.eyeThresholds
const { statusLine, statusRail } = words
// Page-1440-a's state colours: calm #7EC8BE, busy #E8B98A, hot #EC84A0; a tile's edge and surface, calm #2E5A55 on
// #17171F, busy #E8B98A on #1E1A15, hot #EC84A0 on #22161C.
const COLOUR = { calm: 'rgb(126, 200, 190)', busy: 'rgb(232, 185, 138)', hot: 'rgb(236, 132, 160)' }
const EDGE = { calm: 'rgb(46, 90, 85)', busy: COLOUR.busy, hot: COLOUR.hot }
const SURFACE = { calm: 'rgb(23, 23, 31)', busy: 'rgb(30, 26, 21)', hot: 'rgb(34, 22, 28)' }
type Tone = keyof typeof COLOUR

const section = (page: Page) => page.locator('section#status-line')
const slider = (page: Page) => section(page).getByRole('slider', { name: statusLine.sliderName, exact: true })
const contextTile = (page: Page) => section(page).locator('[data-usage-tile] [data-tile]')

/**
 * Waits for every animation and transition on the page that ends in time to end: not the ambient loops, and not the
 * ghost section's scroll-linked stills, which end only when the page scrolls.
 */
const settle = (page: Page) =>
  page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter(a => a.timeline instanceof DocumentTimeline && a.effect?.getComputedTiming().endTime !== Infinity)
        .map(a => a.finished)
    )
  )

async function open(page: Page, width: number): Promise<void> {
  await page.setViewportSize({ width, height: width < 1024 ? 844 : 900 })
  await page.goto('/')
  await section(page).scrollIntoViewIfNeeded()
  // With JavaScript the section enters first (section.ts); without it, it is there at once.
  if (await page.evaluate(() => document.documentElement.hasAttribute('data-js'))) await expect(section(page)).toHaveAttribute('data-entered')
  await settle(page)
}

/** What the state draws: the numeral's colour, the tile's edge and surface, the corners, and the lit eye state. */
async function drawn(page: Page) {
  return section(page).evaluate(root => {
    const css = (selector: string) => {
      const el = root.querySelector(selector)
      if (!el) throw new Error(`the status line section has no ${selector}`)
      return getComputedStyle(el)
    }
    const eyes = [...root.querySelectorAll<HTMLElement>('[data-eyes] > li')]
    // An eye state is lit when its mascot and its ghost are; its words always keep full opacity (WCAG 1.4.3).
    const lit = eyes.filter(li => [...li.querySelectorAll('img, [data-ghost]')].every(part => getComputedStyle(part).opacity === '1'))
    const said = eyes.every(li => [...li.querySelectorAll('.said, .said *')].every(part => getComputedStyle(part).opacity === '1'))
    return {
      numeral: css('[data-usage-number]').color,
      edge: css('[data-usage-tile] [data-tile]').borderLeftColor,
      surface: css('[data-usage-tile] [data-tile]').backgroundColor,
      corners: css('[data-corners]').borderTopColor,
      // The context meter's lit segments.
      fill: css('[data-usage-tile] [role="meter"]').getPropertyValue('--lit'),
      lit: lit.map(li => li.dataset['state']),
      words: said
    }
  })
}

const expected = (tone: Tone) => ({
  numeral: COLOUR[tone],
  edge: EDGE[tone],
  surface: SURFACE[tone],
  corners: COLOUR[tone],
  fill: COLOUR[tone],
  lit: [tone],
  words: true
})

/** The transitions running in the section: each element's changed property, its duration and its easing. */
const transitions = (page: Page) =>
  section(page).evaluate(root =>
    root
      .getAnimations({ subtree: true })
      .filter(a => a instanceof CSSTransition)
      .map(a => {
        const timing = a.effect?.getComputedTiming()
        return { property: a.transitionProperty, duration: timing?.duration, easing: timing?.easing }
      })
  )

/** Every drawn box in the section, so a test can tell that nothing moved. */
const boxes = (page: Page) =>
  section(page).evaluate(root =>
    [...root.querySelectorAll('*')].map(el => {
      const r = el.getBoundingClientRect()
      return [r.x, r.y, r.width, r.height].map(n => Math.round(n * 100) / 100).join(' ')
    })
  )

/** Runs each step after the last: the slider's state depends on the one before. */
const inTurn = (steps: (() => Promise<unknown>)[]) => steps.reduce<Promise<unknown>>((done, step) => done.then(step), Promise.resolve())

/** Presses `key` `times` times. */
const press = (page: Page, key: string, times: number) => inTurn(Array.from({ length: times }, () => () => page.keyboard.press(key)))

async function setTo(page: Page, value: number): Promise<void> {
  await slider(page).fill(String(value))
  await expect(slider(page)).toHaveValue(String(value))
}

test.describe('the usage slider at 1440', () => {
  test.beforeEach(async ({ page }) => open(page, 1440))

  test('arrows move 1 and PgUp/PgDn move 10', async ({ page }) => {
    const range = slider(page)
    await expect(range).toHaveValue(String(samples.sliderStart))
    await range.focus()
    const number = section(page).locator('[data-usage-number]')
    const keys = [
      ['ArrowRight', 73],
      ['ArrowUp', 74],
      ['ArrowLeft', 73],
      ['ArrowDown', 72],
      ['PageUp', 82],
      ['PageDown', 72],
      ['End', 100],
      ['Home', 0]
    ] as const
    await inTurn(
      keys.map(([key, value]) => async () => {
        await page.keyboard.press(key)
        await expect(range).toHaveValue(String(value))
        await expect(number).toHaveText(String(value))
      })
    )
    // The context tile reads the same number: its percentage, its meter's value and its text value.
    await setTo(page, 47)
    await expect(contextTile(page).locator('b')).toHaveText('47%')
    const meter = contextTile(page).getByRole('meter', { name: statusRail.context })
    await expect(meter).toHaveAttribute('aria-valuenow', '47')
    await expect(meter).toHaveAttribute('aria-valuetext', statusRail.reading.replace('{value}', '47').replace('{tone}', statusRail.calm))
  })

  // @timing: it reads the 240 ms crossing while it runs, so it runs alone, after the other browser tests
  // (playwright.config.ts; fix wave item 14).
  test('the state changes at eyeThresholds.busy and .hot, colours only, in 240 ms, and nothing moves', { tag: '@timing' }, async ({ page }) => {
    await setTo(page, busy - 1)
    await settle(page)
    expect(await drawn(page)).toEqual(expected('calm'))
    const crossings = [
      [busy - 1, busy, 'busy'],
      [hot - 1, hot, 'hot'],
      [hot, busy - 1, 'calm']
    ] as const
    const cross = async ([from, to, tone]: (typeof crossings)[number]) => {
      await setTo(page, from)
      await settle(page)
      const before = await boxes(page)
      await setTo(page, to)
      // The colours change together, each over 240 ms with `ease`, and no transition moves anything.
      const running = await transitions(page)
      expect(running.length).toBeGreaterThan(0)
      expect(new Set(running.map(t => `${String(t.duration)} ${String(t.easing)}`))).toEqual(new Set(['240 ease']))
      expect(new Set(running.map(t => t.property))).toEqual(new Set(['color', 'border-left-color', 'background-color', 'opacity', '--lit']))
      await settle(page)
      expect(await drawn(page)).toEqual(expected(tone))
      expect(await boxes(page)).toEqual(before)
      const meter = contextTile(page).getByRole('meter', { name: statusRail.context })
      await expect(meter).toHaveAttribute('aria-valuetext', statusRail.reading.replace('{value}', String(to)).replace('{tone}', statusRail[tone]))
    }
    await inTurn(crossings.map(crossing => () => cross(crossing)))
  })

  test('the state is announced once per change', async ({ page }) => {
    const live = section(page).locator('[aria-live="polite"]')
    await expect(live).toHaveText('')
    await live.evaluate(el => {
      const said: string[] = []
      new MutationObserver(() => said.push(el.textContent ?? '')).observe(el, { childList: true, characterData: true, subtree: true })
      Object.assign(el, { said })
    })
    await slider(page).focus()
    // From 72 (busy): up to hot, a step inside it, back to busy, down through busy to calm.
    await press(page, 'ArrowRight', hot + 2 - samples.sliderStart)
    await press(page, 'ArrowLeft', 1)
    await press(page, 'ArrowLeft', hot + 2 - busy)
    await expect(slider(page)).toHaveValue(String(busy - 1))
    expect(await live.evaluate(el => ('said' in el && Array.isArray(el.said) ? el.said : null))).toEqual([statusRail.hot, statusRail.busy, statusRail.calm])
  })

  test('the threshold text is the facts', async ({ page }) => {
    const states = section(page).locator('[data-states] li')
    await expect(states).toHaveText([
      `under ${busy} ${statusLine.thresholds[0]!.text}`,
      `${busy} to ${hot - 1} ${statusLine.thresholds[1]!.text}`,
      `from ${hot} ${statusLine.thresholds[2]!.text}`
    ])
    await expect(section(page).locator('[data-eyes] li')).toHaveText([
      `under ${busy}% ${statusLine.eyes[0]!.text}`,
      `${busy} to ${hot - 1}% ${statusLine.eyes[1]!.text}`,
      `from ${hot}% ${statusLine.eyes[2]!.text}`
    ])
    // The scale under the track, its marks standing at the thresholds.
    const ticks = section(page).locator('[data-ticks] span')
    await expect(ticks).toHaveText(['0', String(busy), String(hot), '100'])
    const at = await section(page)
      .locator('[data-ticks]')
      .evaluate(scale => {
        const box = scale.getBoundingClientRect()
        return [...scale.children].map(tick => (tick.getBoundingClientRect().left - box.left) / box.width)
      })
    expect(at[1]).toBeCloseTo(busy / 100, 2)
    expect(at[2]).toBeCloseTo(hot / 100, 2)
  })

  test('the handle is 28 px with round corners, centred on its value along the track', async ({ page }) => {
    const handle = await measureHandle(slider(page))
    expect(handle.width).toBe(28)
    expect(handle.height).toBe(28)
    const track = await section(page).locator('[data-ticks]').boundingBox()
    if (!track) throw new Error('no scale under the track')
    expect(handle.centre).toBeCloseTo(track.x + (track.width * samples.sliderStart) / 100, 0)
    expect(handle.rounded).toBeGreaterThanOrEqual(2)
  })

  test('the line under pressure reads 88, 91 and 76 with hot eyes', async ({ page }) => {
    const line = section(page).locator('[data-pressure]')
    await expect(line).toBeVisible()
    expect(await line.getByRole('meter').evaluateAll(meters => meters.map(m => m.getAttribute('aria-valuenow')))).toEqual(
      samples.pressure.tiles.map(tile => String(tile.value))
    )
    await expect(line.locator('[data-ghost]').filter({ visible: true })).toHaveAttribute('data-state', 'hot')
    await expect(line).toContainText(statusLine.pr.replace('{pr}', String(samples.pressure.pr)))
    await expect(line).toContainText(statusLine.pressureNotes[0]!.replace('{contextAt}', String(samples.pressure.contextAt)))
  })

  test('has no axe violations', async ({ page }) => {
    const { violations } = await new AxeBuilder({ page }).include('section#status-line').analyze()
    expect(violations.map(v => v.id)).toEqual([])
  })
})

test.describe('the usage slider under reduced motion', () => {
  test.use({ reducedMotion: 'reduce' })

  test('changes its colours at once', async ({ page }) => {
    await open(page, 1440)
    await setTo(page, busy - 1)
    await setTo(page, busy)
    expect(await transitions(page)).toEqual([])
    expect(await drawn(page)).toEqual(expected('busy'))
  })
})

/** The handle's drawn box, found by its gold border in a shot of the range, and how rounded its corners draw. The
 * radius itself (5 px, 6 px on touch) is a token tokens.spec.ts holds to the boards. */
async function measureHandle(range: Locator) {
  const box = await range.boundingBox()
  if (!box) throw new Error('the range is not drawn')
  const png = await range.screenshot()
  const gold = await range.page().evaluate(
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
      const { data } = context.getImageData(0, 0, image.width, image.height)
      // Gold #FFC83D, give or take the page's scanlines.
      const isGold = (i: number) => Math.abs(data[i]! - 255) < 12 && Math.abs(data[i + 1]! - 200) < 12 && Math.abs(data[i + 2]! - 61) < 12
      const xs: number[] = []
      const ys: number[] = []
      for (let y = 0; y < image.height; y++)
        for (let x = 0; x < image.width; x++)
          if (isGold((y * image.width + x) * 4)) {
            xs.push(x)
            ys.push(y)
          }
      const top = Math.min(...ys)
      // How far in from the box's left the top edge's gold starts: 0 for a square corner, more the rounder it is.
      const firstOnTop = xs.filter((_, i) => ys[i] === top).reduce((a, b) => Math.min(a, b), Infinity) - Math.min(...xs)
      return { left: Math.min(...xs), right: Math.max(...xs), top, bottom: Math.max(...ys), firstOnTop }
    },
    `data:image/png;base64,${png.toString('base64')}`
  )
  return { width: gold.right - gold.left + 1, height: gold.bottom - gold.top + 1, centre: box.x + (gold.left + gold.right + 1) / 2, rounded: gold.firstOnTop }
}

test.describe('the usage slider on touch', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

  test('touch handle is 44 px', async ({ page }) => {
    await open(page, 390)
    const handle = await measureHandle(slider(page))
    expect(handle.width).toBe(44)
    expect(handle.height).toBe(44)
    expect(handle.rounded).toBeGreaterThanOrEqual(2)
    // The page never scrolls sideways.
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
  })
})

test.describe('the status line section without JavaScript', () => {
  test.use({ javaScriptEnabled: false })

  for (const width of [1440, 390]) {
    test(`at ${width} the range is hidden and the three states show`, async ({ page }) => {
      await open(page, width)
      await expect(section(page).getByRole('slider', { includeHidden: true })).toHaveCount(1)
      await expect(section(page).getByRole('slider', { includeHidden: true })).toBeHidden()
      await expect(section(page).locator('[data-usage-number]')).toHaveText(String(samples.sliderStart))
      const eyes = section(page).locator('[data-eyes] > li')
      await expect(eyes).toHaveCount(3)
      await Promise.all((await eyes.all()).map(li => expect(li).toBeVisible()))
      expect(await drawn(page)).toMatchObject({ lit: ['calm', 'busy', 'hot'], words: true })
      await expect(section(page).locator('[data-states]')).toBeVisible({ visible: width === 1440 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
    })
  }
})
