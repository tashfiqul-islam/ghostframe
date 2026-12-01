import { expect, test } from '@playwright/test'
import { formatDay, releaseNotesPage, roadLabel } from '#build/release-notes/releases'
import { siteData } from '#build/site-data/site-data'
import { words } from '../content/words'

const { releases, facts } = siteData()
const model = releaseNotesPage(releases)
const newest = releases[0]!
const oldest = releases.at(-1)!
const said = words.releaseNotes
// Releases-1440 and Releases-390: amber (--busy-eye) for a release on main, green (--calm-eye) for the latest tagged one
// (HANDOFF 16), gold for the release week, Fog before it.
const AMBER = 'rgb(250, 179, 135)'
const GREEN = 'rgb(91, 235, 166)'
const GOLD = 'rgb(255, 200, 61)'
const FOG = 'rgb(126, 200, 190)'

test.describe('the release header at 1440', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('heads the page with the board heading in the 64 px display type', async ({ page }) => {
    await page.goto('/releases/')
    const h1 = page.getByRole('heading', { level: 1 })
    await expect(h1).toHaveText(said.heading.join(' '))
    await expect(h1).toHaveCSS('font-size', '64px')
  })

  test('frames the newest version in 96 px mono with its state, counts and compare range', async ({ page }) => {
    await page.goto('/releases/')
    const frame = page.locator('[data-version-frame]')
    await expect(frame.locator('[data-version]')).toHaveText(`v${newest.version}`)
    await expect(frame.locator('[data-version]')).toHaveCSS('font-size', '96px')
    // The newest release is on main and not tagged yet (amber, no date), or tagged: latest (green) beside its date.
    const state = frame.locator('[data-state]')
    const date = frame.locator('[data-state-date]')
    if (newest.state.kind === 'untagged') {
      await expect(state).toHaveText(said.states.untagged)
      await expect(state).toHaveCSS('color', AMBER)
      await expect(date).toHaveCount(0)
    } else {
      expect(newest.state.kind).toBe('latest')
      await expect(state).toHaveText(said.states.latest)
      await expect(state).toHaveCSS('color', GREEN)
      await expect(date).toHaveText(formatDay(newest.state.date))
    }
    await expect(frame.locator('[data-commits]')).toHaveText(String(newest.history.commits))
    await expect(frame.locator('[data-notes]')).toHaveText(String(model.notes[0]))
    // The arrow is drawn, not read: a screen reader hears "<from> to <to>", never "right arrow".
    await expect(frame.locator('[data-compare] .arrow')).toHaveText('→')
    await expect(frame.locator('[data-compare] .arrow')).toHaveAttribute('aria-hidden', 'true')
    await expect(frame.locator('[data-compare]')).toHaveText(`${newest.history.from} → ${said.rangeTo} ${newest.history.to}`)
    await expect(frame.locator('[data-compare] .sr-only')).toHaveText(said.rangeTo)
  })

  test('draws the road to the first release: one bar per day, the release week gold, its numbers in the label', async ({ page }) => {
    await page.goto('/releases/')
    const chart = page.locator('[data-road]').getByRole('img')
    await expect(chart).toHaveAttribute('aria-label', roadLabel(oldest.history))
    const days = chart.locator('[data-day]')
    await expect(days).toHaveCount(oldest.history.perDay.length)
    const bars = await days.evaluateAll(elements => elements.map(day => getComputedStyle(day.querySelector('[data-bar]')!).backgroundImage))
    oldest.history.perDay.forEach((day, i) => {
      if (day.count > 0) expect([day.date, bars[i]]).toEqual([day.date, expect.stringContaining(day.release ? GOLD : FOG)])
    })
    await expect(page.locator('[data-road-total]')).toHaveText(String(oldest.history.commits))
  })

  test('links the Atom feed and the releases on GitHub', async ({ page }) => {
    await page.goto('/releases/')
    const header = page.locator('[data-release-header]')
    await expect(header.getByRole('link', { name: said.feedLink })).toHaveAttribute('href', model.feed)
    await expect(header.getByRole('link', { name: said.github.text })).toHaveAttribute('href', `${facts.repository}/releases`)
  })

  test('shows one filter chip per group, ALL pressed, each counted', async ({ page }) => {
    await page.goto('/releases/')
    const chips = page.getByRole('group', { name: said.filters }).getByRole('button')
    await expect(chips).toHaveText(model.chips.map(c => `${c.label} ${c.count}`))
    await expect(chips.first()).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('[data-filter][aria-pressed="true"]')).toHaveCount(1)
  })
})

test.describe('the release header at 390', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('heads the page with the 40 px display type on a line height of 1', async ({ page }) => {
    await page.goto('/releases/')
    const h1 = page.getByRole('heading', { level: 1 })
    await expect(h1).toHaveCSS('font-size', '40px')
    await expect(h1).toHaveCSS('line-height', '40px')
  })

  test('fits the version frame and the road chart in the column', async ({ page }) => {
    await page.goto('/releases/')
    await expect(page.locator('[data-version]')).toHaveCSS('font-size', '68px')
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBe(0)
    const chart = await page.locator('[data-road]').getByRole('img').boundingBox()
    expect(chart!.x).toBeGreaterThanOrEqual(20)
    expect(chart!.x + chart!.width).toBeLessThanOrEqual(370)
  })
})

test.describe('the filter bar without JavaScript', () => {
  test.use({ javaScriptEnabled: false })

  test('is hidden, chips and all', async ({ page }) => {
    await page.goto('/releases/')
    await expect(page.getByRole('group', { name: said.filters })).toBeHidden()
    await expect(page.locator('[data-filter]').first()).toBeHidden()
  })
})
