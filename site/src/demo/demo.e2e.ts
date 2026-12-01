import { AxeBuilder } from '@axe-core/playwright'
import { expect, test, type Locator, type Page } from '@playwright/test'

import { session } from '../content/session'
import { words } from '../content/words'

const { demo } = words
const section = (page: Page) => page.locator('section#demo')
const controls = (page: Page) => [
  ...[demo.pause, demo.replay, demo.readAsText].map(name => section(page).getByRole('button', { name, includeHidden: true })),
  ...session.pane.tabs.map(tab => section(page).getByRole('tab', { name: tab.label, includeHidden: true })),
  section(page).getByRole('tab', { name: demo.conversation, includeHidden: true })
]

/**
 * The finished turn reads, and the text version waits, hidden. Without JavaScript every control and tab waits, hidden;
 * under reduced motion the tabs and Read as text are armed and only Pause and Replay stay hidden (fix wave item 6).
 */
async function finishedTurn(page: Page, armed: boolean): Promise<void> {
  const terminal = section(page).locator('[data-terminal]')
  await expect(terminal.locator('[data-conversation]')).toBeVisible()
  await expect(terminal.locator('[data-conversation]')).toContainText(session.prompt)
  await expect(terminal.locator('[data-conversation]')).toContainText(session.receipt.counts)
  await expect(terminal.locator('[data-pane-tab="timeline"]')).toBeVisible()
  await expect(terminal.locator('[data-pane-tab="timeline"]')).toContainText(session.pane.head.summary)
  const playback = [demo.pause, demo.replay].map(name => section(page).getByRole('button', { name, includeHidden: true }))
  await Promise.all(playback.flatMap(control => [expect(control).toHaveCount(1), expect(control).toBeHidden()]))
  if (!armed) await Promise.all(controls(page).flatMap(control => [expect(control).toHaveCount(1), expect(control).toBeHidden()]))
  else await expect(section(page).getByRole('button', { name: demo.readAsText })).toBeVisible()
  // The text version is built and waits, hidden, for Read as text.
  const version = section(page).locator('[data-text-version]')
  await expect(version).toBeHidden()
  await expect(version.getByRole('table', { includeHidden: true })).toHaveCount(1)
  await expect(version).toContainText(session.answer.lead, { useInnerText: false })
}

/** At 390: the crop scrolls sideways in its own labelled box, and the page never does. */
async function cropScrolls(page: Page): Promise<void> {
  const crop = section(page).locator('[data-crop]')
  await expect(crop).toHaveAttribute('tabindex', '0')
  await expect(crop).toHaveAccessibleName(demo.cropLabel)
  const seen = await crop.evaluate(el => ({
    overflow: getComputedStyle(el).overflowX,
    scrolls: el.scrollWidth > el.clientWidth,
    size: getComputedStyle(el.querySelector('pre')!).fontSize,
    page: document.documentElement.scrollWidth - document.documentElement.clientWidth
  }))
  expect(seen).toEqual({ overflow: 'auto', scrolls: true, size: '11px', page: 0 })
  // Page-390-a: the box 350 x 452, cropped to the conversation.
  const box = await section(page).locator('[data-terminal]').boundingBox()
  expect([box?.width, box?.height]).toEqual([350, 452])
  await expect(section(page).locator('[data-conversation]')).toBeVisible()
  await expect(section(page).locator('[data-grid-label]')).toBeHidden()
}

/** At 390 the view switch and the pager wait, hidden (shown only where the player arms them: `armed`). */
async function viewSwitch(page: Page, armed: boolean): Promise<void> {
  const shown = (locator: Locator) => (armed ? expect(locator).toBeVisible() : expect(locator).toBeHidden())
  await shown(section(page).getByRole('tablist', { name: demo.views, includeHidden: true }))
  await shown(section(page).locator('[data-demo-controls]'))
}

test.describe('the demo', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('the terminal is a <pre> with translate=no, 160 × 41 cells at 12.5 px with 20 px rows', async ({ page }) => {
    await page.goto('/')
    const terminal = section(page).locator('[data-terminal]')
    const box = await terminal.boundingBox()
    // handoff-vs-export row 1: a 1280 x 656 box, 160 x 41 cells of the 8 x 16 grid.
    expect([box?.width, box?.height]).toEqual([160 * 8, 41 * 16])
    await expect(section(page)).toContainText(demo.grid)
    const pres = await terminal.locator('pre').evaluateAll(list =>
      list.map(pre => ({
        translate: pre.getAttribute('translate'),
        size: getComputedStyle(pre).fontSize,
        row: getComputedStyle(pre).lineHeight,
        // Text runs only: no element per cell.
        nested: pre.querySelectorAll('span *').length
      }))
    )
    // The conversation and the five tabs: one pre each.
    expect(pres).toHaveLength(1 + session.pane.tabs.length)
    for (const pre of pres) expect(pre).toEqual({ translate: 'no', size: '12.5px', row: '20px', nested: 0 })
    // The story, so the facts check leaves it alone.
    expect(await terminal.evaluate(el => el.closest('[data-demo]') !== null)).toBe(true)
  })

  test('only the Timeline tab shows, and the conversation sits left of the pane', async ({ page }) => {
    await page.goto('/')
    const terminal = section(page).locator('[data-terminal]')
    await Promise.all(
      session.pane.tabs.map(tab => {
        const pre = terminal.locator(`[data-pane-tab="${tab.id}"]`)
        return tab.id === 'timeline' ? expect(pre).toBeVisible() : expect(pre).toBeHidden()
      })
    )
    const left = await terminal.locator('[data-conversation]').boundingBox()
    const right = await terminal.locator('[data-pane]').boundingBox()
    // Page-1440-a: the pane 520 px wide at the terminal's right.
    expect(right?.width).toBe(520)
    expect((left?.x ?? 0) + (left?.width ?? 0)).toBeLessThanOrEqual(right?.x ?? 0)
  })

  for (const width of [1024, 1280]) {
    test(`at ${width} the terminal scales by width / 1440, as the stage does`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/')
      const box = await section(page).locator('[data-terminal]').boundingBox()
      const k = (await page.evaluate(() => document.documentElement.clientWidth)) / 1440
      expect(box?.width).toBeCloseTo(1280 * k, 0)
      expect(box?.height).toBeCloseTo(656 * k, 0)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
    })
  }

  test('axe finds nothing in the demo', async ({ page }) => {
    await page.goto('/')
    const { violations } = await new AxeBuilder({ page }).include('#demo').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
    expect(violations.map(v => v.id)).toEqual([])
  })
})

test.describe('the demo at 390', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('the crop scrolls in its own box and the page never scrolls sideways', async ({ page }) => {
    await page.goto('/')
    await cropScrolls(page)
    await viewSwitch(page, true)
  })

  test('axe finds nothing in the demo', async ({ page }) => {
    await page.goto('/')
    const { violations } = await new AxeBuilder({ page }).include('#demo').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
    expect(violations.map(v => v.id)).toEqual([])
  })
})

// Review Focus 1 (plan pr-2.md): with JavaScript off and under reduced motion the finished turn is readable, the
// playback's controls are hidden and the page never scrolls sideways at 390.
for (const [mode, options, armed] of [
  ['without JavaScript', { javaScriptEnabled: false }, false],
  ['under reduced motion', { reducedMotion: 'reduce' }, true]
] as const) {
  test.describe(`the demo ${mode}`, () => {
    test.use(options)

    test('the finished turn is readable and the playback controls are hidden', async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto('/')
      await finishedTurn(page, armed)
    })

    test('at 390 the finished turn is readable, the crop scrolls in its own box and the page never scrolls sideways', async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 })
      await page.goto('/')
      await finishedTurn(page, armed)
      await cropScrolls(page)
      await viewSwitch(page, armed)
    })
  })
}
