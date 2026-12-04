// The install section (Page-1440-b, Page-390-b, data-sec 6; HANDOFF 7.3): three steps, what it needs, the widths and the
// undo. Every command, the Claude Code range, the runtime and the widths are facts, read here as the page must show them.
import { AxeBuilder } from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

import { siteData } from '#build/site-data/site-data'
import { words } from '../content/words'

const { commands, statusLineCommand, undoCommand, claudeCode, statusLineNeeds, paneWidths, iconsOption } = siteData().facts
const { install } = words
const section = (page: Page) => page.locator('section#install')
const shown = (page: Page, selector: string) => section(page).locator(selector).locator('[data-command]').allTextContents()
const tablist = (page: Page) => section(page).getByRole('tablist', { name: install.terminal, exact: true })
const label = (wording: (typeof install.tabs)[number]['label']) => (typeof wording === 'string' ? wording : wording.text)

test.describe('the install section', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test("step 1 shows facts.commands' two rows", async ({ page }) => {
    await page.goto('/')
    expect(await shown(page, '[data-step="1"]')).toEqual(commands.slice(0, 2))
  })

  test('step 2 shows facts.statusLineCommand, the undo shows facts.undoCommand', async ({ page }) => {
    await page.goto('/')
    expect(await shown(page, '[data-step="2"]')).toEqual([statusLineCommand])
    expect(await shown(page, '[data-undo]')).toEqual([undoCommand])
    // Each command row has its own copy button.
    await expect(section(page).getByRole('button', { name: words.copy.label })).toHaveCount(4)
  })

  test('the needs row is StatusLineNeeds, the Claude Code range is facts.claudeCode', async ({ page }) => {
    await page.goto('/')
    const needs = section(page).locator('[data-needs]')
    await expect(needs.locator('[data-fact="status-line-needs"]')).toHaveText(statusLineNeeds)
    // The upper bound is exclusive, so the words say "below", as the JSON-LD and llms.txt do (residual round 3).
    await expect(needs).toContainText(`${claudeCode.from} to below ${claudeCode.below}`)
    await expect(needs).toContainText(iconsOption)
  })

  test('the width rows are facts.paneWidths', async ({ page }) => {
    await page.goto('/')
    expect(await section(page).locator('[data-widths] [data-range]').allInnerTexts()).toEqual([
      `under ${paneWidths.oneLine}`,
      `${paneWidths.oneLine} to ${paneWidths.full - 1}`,
      `${paneWidths.full} and up`
    ])
  })

  test('terminal tabs mirror ?terminal=vs-code', async ({ page }) => {
    await page.goto('/?terminal=vs-code')
    const tabs = tablist(page).getByRole('tab')
    await expect(tabs).toHaveCount(install.tabs.length)
    const vsCode = tablist(page).getByRole('tab', { name: 'VS Code', exact: true })
    await expect(vsCode).toHaveAttribute('aria-selected', 'true')
    await expect(section(page).locator('[data-panel="vs-code"]')).toBeVisible()
    await expect(section(page).locator('[data-panel="windows-terminal"]')).toBeHidden()
    const other = install.tabs.at(-1)!
    await tablist(page)
      .getByRole('tab', { name: label(other.label), exact: true })
      .click()
    expect(new URL(page.url()).searchParams.get('terminal')).toBe(other.id)
    await expect(section(page).locator(`[data-panel="${other.id}"]`)).toBeVisible()
  })

  // Residual round N1: every well is the board's 48 px on one line (Page-1440-b), the marketplace row aside: with its
  // #dist ref it no longer fits the steps column at 1440, so it wraps at its spaces onto a second line, as the plugin
  // rows do wherever their column is too narrow (Install.astro).
  test('every command well is 48 px tall, the marketplace row one or two lines', async ({ page }) => {
    await page.goto('/')
    const heights = await section(page)
      .locator('[data-command-block]')
      .evaluateAll(list => list.map(el => el.getBoundingClientRect().height))
    expect(heights.slice(1)).toEqual([48, 48, 48])
    expect([48, 68]).toContain(heights[0])
  })

  test('has no axe violations', async ({ page }) => {
    await page.goto('/')
    const results = await new AxeBuilder({ page }).include('section#install').analyze()
    expect(results.violations).toEqual([])
  })
})

test.describe('the install section without JavaScript', () => {
  test.use({ viewport: { width: 1440, height: 900 }, javaScriptEnabled: false })

  test('shows every terminal, each under its name, and no tabs', async ({ page }) => {
    await page.goto('/')
    await expect(section(page).getByRole('tablist')).toBeHidden()
    await Promise.all(
      install.tabs.flatMap(tab => {
        const panel = section(page).locator(`[data-panel="${tab.id}"]`)
        return [expect(panel).toBeVisible(), expect(panel).toContainText(label(tab.label))]
      })
    )
  })
})

test.describe('the install section at 390', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('the page never scrolls sideways, and the long command wraps whole', async ({ page }) => {
    await page.goto('/')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
    const code = section(page).locator('[data-step="1"] [data-command]').first()
    expect(await code.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
    // The meters' line is a 1440 piece: the 390 board draws none.
    await expect(section(page).locator('[data-meters-boot]')).toBeHidden()
  })

  test("the plugin row is one line, the board's 48 px, its command whole, and COPIED ✓ does not reflow it", async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.goto('/')
    const well = section(page).locator('[data-step="1"] [data-command-block]').nth(1)
    const measure = () =>
      well.evaluate(el => {
        const code = el.querySelector('[data-command]')!
        return { height: el.getBoundingClientRect().height, whole: code.scrollWidth <= code.clientWidth }
      })
    expect(await measure()).toEqual({ height: 48, whole: true })
    await well.getByRole('button', { name: words.copy.label }).click()
    await expect(well.getByRole('button', { name: words.copy.label })).toHaveText(words.copy.copied)
    expect((await measure()).height).toBe(48)
  })
})

// From 600 to 1279 the install commands wrap at whole words, as the marketplace row does at 390, and never end in an
// ellipsis: the board shows each command whole (fix wave item 4; residual round, 600 to 1023).
for (const width of [600, 768, 1023, 1024, 1200, 1280]) {
  test.describe(`the install section at ${String(width)}`, () => {
    test.use({ viewport: { width, height: 900 } })

    test('every command shows whole, the plugin rows also while they say COPIED ✓', async ({ page, context }) => {
      await context.grantPermissions(['clipboard-read', 'clipboard-write'])
      await page.goto('/')
      const cut = () => page.locator('[data-command]').evaluateAll(list => list.filter(el => el.scrollWidth > el.clientWidth).map(el => el.textContent))
      expect(await cut()).toEqual([])
      // COPIED ✓ widens the copy button; the command makes room by wrapping, not by an ellipsis.
      // One well at a time, measured while it still says COPIED ✓ (it holds 1.2 s).
      // A real pointer click, once the page holds still: the section enters by an 8 px rise when it comes into view
      // (section.ts), and while anything moves the button Playwright retries its click, scrolling the button to the
      // window's top on a retry, where the docked bar slides over it (on loaded runs the press then lands on the bar).
      const wells = await section(page).locator('[data-step="1"] [data-command-block]').all()
      await wells[0]!.scrollIntoViewIfNeeded()
      await expect(section(page)).toHaveAttribute('data-entered', /./)
      const still = () =>
        page.evaluate(() =>
          Promise.all(
            document
              .getAnimations()
              .filter(a => a.timeline === document.timeline && Number.isFinite(a.effect?.getComputedTiming().endTime))
              .map(a => a.finished)
          )
        )
      await wells.reduce<Promise<void>>(
        (done, well) =>
          done.then(async () => {
            await still()
            await well.getByRole('button', { name: words.copy.label }).click()
            await expect(well).toHaveAttribute('data-state', 'copied')
            return expect(await cut()).toEqual([])
          }),
        Promise.resolve()
      )
    })
  })
}

test.describe('the install section at 1024', () => {
  test.use({ viewport: { width: 1024, height: 900 } })

  test("step 2's chips stay in the steps column, clear of what it needs", async ({ page }) => {
    await page.goto('/')
    // Each chip's right edge, against the steps column's and the needs rows' left edge.
    const right = await section(page)
      .locator('[data-step="2"] .chain span')
      .evaluateAll(chips => Math.max(...chips.map(chip => chip.getBoundingClientRect().right)))
    const steps = (await section(page).locator('.steps').boundingBox())!
    const need = (await section(page).locator('[data-needs] .need').first().boundingBox())!
    expect(right).toBeLessThanOrEqual(steps.x + steps.width)
    expect(right).toBeLessThan(need.x)
  })
})
