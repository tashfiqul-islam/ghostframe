import { expect, test, type Locator, type Page } from '@playwright/test'

import { words } from '../content/words'

const { statusRail, notFound, hero } = words

test('the 404 draws the status rail empty: the slot, its words and three tiles with no reading', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/404.html')
  const rail = page.locator('[data-status-rail]')
  await expect(rail.getByText(statusRail.empty)).toBeVisible()
  await expect(rail.getByText(statusRail.docked)).toBeVisible()
  await expect(rail.locator('[data-slot]')).toBeVisible()
  await expect(rail.getByText(notFound.code, { exact: true })).toBeVisible()
  const tiles = rail.getByRole('img')
  await expect(tiles).toHaveCount(3)
  await Promise.all(
    [statusRail.context, statusRail.fiveHour, statusRail.week].flatMap((tile, i) => [
      expect(tiles.nth(i)).toHaveAccessibleName(statusRail.unknown.replace('{tile}', tile)),
      expect(tiles.nth(i)).toContainText(statusRail.none)
    ])
  )
})

/** Boxes in the rail, [x, y from the rail's top, width, height], to a tenth of a pixel. */
async function railBoxes(page: Page) {
  return page.locator('[data-status-rail]').evaluate(rail => {
    const top = rail.getBoundingClientRect().y
    const box = (el: Element) => {
      const r = el.getBoundingClientRect()
      return [r.x, r.y - top, r.width, r.height].map(n => Math.round(n * 10) / 10)
    }
    const all = (sel: string) => [...rail.querySelectorAll(sel)].map(box)
    return { height: box(rail)[3], slot: all('[data-slot]'), tiles: all('[role="img"]'), meters: all('[role="img"] i') }
  })
}

// The 404's rail as it shipped before the readings (measured at 7402b3a): extending the rail moves none of it.
test.describe('the 404 rail is unchanged', () => {
  test('at 1440', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/404.html')
    expect(await railBoxes(page)).toEqual({
      height: 100,
      slot: [[80, 32.7, 48, 44]],
      tiles: [
        [275.6, 31.3, 356.1, 46.9],
        [639.7, 31.3, 356.1, 46.9],
        [1003.9, 31.3, 356.1, 46.9]
      ],
      meters: [
        [290.6, 60.2, 327.1, 12],
        [654.7, 60.2, 327.1, 12],
        [1018.9, 60.2, 327.1, 12]
      ]
    })
  })

  test('at 390', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/404.html')
    expect(await railBoxes(page)).toEqual({
      height: 152.5,
      slot: [[20, 45.6, 48, 44]],
      tiles: [
        [20, 97.6, 111.3, 46.9],
        [139.3, 97.6, 111.3, 46.9],
        [258.7, 97.6, 111.3, 46.9]
      ],
      meters: [
        [29, 126.5, 94.3, 12],
        [148.3, 126.5, 94.3, 12],
        [267.7, 126.5, 94.3, 12]
      ]
    })
  })

  // The words cannot fit the 280 px column on one line (37 characters at 11 px, tracked, are 297 px): the label breaks
  // only where its two phrases meet (no-break spaces inside them, read here as spaces).
  test('at 320 its label breaks between its phrases, never inside one, with no sideways scroll', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 })
    await page.goto('/404.html')
    const phrases = statusRail.empty.split(' · ')
    const lines = await page.locator('[data-status-rail]').evaluate(
      (rail, list) =>
        list.map(phrase => {
          const walker = document.createTreeWalker(rail, NodeFilter.SHOW_TEXT)
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            const at = node.textContent?.replaceAll('\u00a0', ' ').indexOf(phrase) ?? -1
            if (at < 0) continue
            const range = document.createRange()
            range.setStart(node, at)
            range.setEnd(node, at + phrase.length)
            return new Set([...range.getClientRects()].map(r => Math.round(r.top))).size
          }
          throw new Error(`the rail does not say "${phrase}"`)
        }),
      phrases
    )
    expect(lines).toEqual(phrases.map(() => 1))
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  })
})

const heroRail = (page: Page) => page.locator('#top [data-status-rail]')

// The board's sample session (Page-1440-a; the handoff's content.ts:46-64).
test('the rail reads the sample session at 1440', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  const rail = heroRail(page)
  const stage = await page.locator('#top [data-stage-scaled]').boundingBox()
  const box = await rail.boundingBox()
  if (!stage || !box) throw new Error('the hero has no stage or status rail')
  // Page-1440-a: the rail spans the stage's foot, 800 px down and 100 px tall.
  expect([box.x, box.y - stage.y, box.width, box.height]).toEqual([0, 800, 1440, 100])
  await expect(rail.getByText(hero.railNote)).toBeVisible()
  await expect(rail.getByText(statusRail.docked)).toBeVisible()
  await Promise.all(
    ['Opus 5.5', 'medium', 'ghostframe', '+9.3k', '−524', 'cache 52m', '41%', '34%', '8%', '↻ 2h 10m', '↻ Mon'].map(text =>
      expect(rail.getByText(text, { exact: true }).filter({ visible: true })).toBeVisible()
    )
  )
  await expect(rail.getByText('main ●', { exact: true })).toBeVisible()
  // The ghost docks where the empty rail's slot stands, its eyes calm (#5BEBA6).
  const eye = rail.locator('[data-ghost] .eye').first()
  await expect(eye).toBeVisible()
  await expect(eye).toHaveCSS('background-color', 'rgb(91, 235, 166)')
  await expect(rail.locator('[data-ghost]').filter({ visible: true })).toHaveAttribute('data-state', 'calm')
  // Two of five effort pips lit (amber), then the effort's word.
  await expect(rail.locator('[data-effort]')).toHaveAttribute('data-effort', '2')
})

test('at 390 the rail is one line', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  const rail = heroRail(page)
  await expect(rail.getByText(hero.narrow.replace('{oneLine}', '90'))).toBeVisible()
  await expect(rail.getByText(hero.railNote)).toBeHidden()
  const line = rail.locator('[data-rail-line]')
  await expect(line).toHaveText('Opus 5.5 · main ● · ctx 41% · 5h 34% · wk 8%')
  // One line: as tall as one line of its text (11 px type).
  const height = await line.evaluate(el => el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight))
  expect(height).toBeCloseTo(1, 1)
  await expect(rail.getByRole('meter')).toHaveCount(0)
  await expect(rail.locator('[data-ghost]').filter({ visible: true })).toHaveCount(1)
})

test('at 320 the one line breaks only between its readings, with no sideways scroll', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await page.goto('/')
  // The model, then each reading after its separator: the branch, context, 5-hour and week.
  const items = heroRail(page).locator('[data-rail-line] > *')
  await expect(items).toHaveCount(5)
  // Each on one line: no taller than one line of its text.
  const lines = await items.evaluateAll(list => list.map(el => el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)))
  for (const n of lines) expect(n).toBeLessThan(1.5)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

/** The colours along the middle row of `el`'s pixels, one per CSS pixel. */
async function row(page: Page, el: Locator): Promise<number[][]> {
  const png = (await el.screenshot()).toString('base64')
  return page.evaluate(async data => {
    const img = new Image()
    img.src = `data:image/png;base64,${data}`
    await img.decode()
    const canvas = new OffscreenCanvas(img.width, img.height)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('no 2d context')
    ctx.drawImage(img, 0, 0)
    const { data: px } = ctx.getImageData(0, Math.floor(img.height / 2), img.width, 1)
    return Array.from({ length: img.width }, (_, x) => [px[x * 4]!, px[x * 4 + 1]!, px[x * 4 + 2]!])
  }, png)
}

const TRACK = '42,42,52' // --line-2
const CALM = '126,200,190' // --calm
const PACE = '236,236,241' // --rail-text
const GAP = '23,23,31' // --surface-2, the tile behind
/** The nearest of the meter's colours: the page's scanline overlay shifts every pixel a little. */
function nearest(p: number[]): string {
  const dist = (c: string) => c.split(',').reduce((sum, v, i) => sum + (Number(v) - p[i]!) ** 2, 0)
  return [TRACK, CALM, PACE, GAP].reduce((best, c) => (dist(c) < dist(best) ? c : best))
}

/** Runs of equal labels along a row, as [label, length]. */
function runs(labels: string[]): [string, number][] {
  const out: [string, number][] = []
  for (const c of labels) {
    const last = out.at(-1)
    if (last?.[0] === c) last[1]++
    else out.push([c, 1])
  }
  return out
}

test('each meter has role meter and a text value', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  const meters = heroRail(page).getByRole('meter')
  await expect(meters).toHaveCount(3)
  const readings = [
    { name: statusRail.context, value: 41, pace: null },
    { name: statusRail.fiveHour, value: 34, pace: 46 },
    { name: statusRail.week, value: 8, pace: 22 }
  ]
  const check = async ({ name, value, pace }: (typeof readings)[number], i: number) => {
    const meter = meters.nth(i)
    await expect(meter).toHaveAccessibleName(name)
    await expect(meter).toHaveAttribute('aria-valuenow', String(value))
    await expect(meter).toHaveAttribute('aria-valuemin', '0')
    await expect(meter).toHaveAttribute('aria-valuemax', '100')
    await expect(meter).toHaveAttribute('aria-valuetext', statusRail.reading.replace('{value}', String(value)).replace('{tone}', statusRail.calm))
    const box = await meter.boundingBox()
    if (!box) throw new Error(`the ${name} meter has no box`)
    expect(box.height).toBe(12)
    const pixels = await row(page, meter)
    const all = runs(pixels.map(nearest))
    // Lit to its value: calm segments up to value% of the width, then the empty track.
    const lastCalm = pixels.findLastIndex(p => nearest(p) === CALM)
    expect(lastCalm).toBeLessThan((box.width * value) / 100)
    expect(lastCalm).toBeGreaterThanOrEqual((box.width * value) / 100 - 8)
    // The white block marks even pace: 5 px at pace% of the width.
    const paceAt = pixels.findIndex(p => nearest(p) === PACE)
    if (pace === null) expect(paceAt).toBe(-1)
    else {
      // Within the crop's rounding: the box's fractional x, and the block's own pixel snap.
      expect(Math.abs(paceAt - (box.width * pace) / 100)).toBeLessThan(1.5)
      expect(all.find(([c]) => c === PACE)?.[1]).toBe(5)
    }
    // Segments 5 px wide with 3 px gaps, every whole one (the context meter has no pace block across them).
    // A segment is lit or not, so the one the value ends in may be part calm, part track.
    if (pace === null) {
      // The first and last runs may be cut by the screenshot's whole-pixel crop of a box at a fractional x.
      const segments = runs(pixels.map(p => (nearest(p) === GAP ? 'gap' : 'segment'))).slice(1, -1)
      expect(segments.length).toBeGreaterThan(50)
      expect(segments).toEqual(segments.map(([kind]) => (kind === 'segment' ? ['segment', 5] : ['gap', 3])))
      expect(new Set(all.map(([c]) => c))).toEqual(new Set([CALM, TRACK, GAP]))
    }
  }
  await Promise.all(readings.map(check))
})
