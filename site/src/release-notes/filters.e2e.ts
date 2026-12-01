import { expect, test, type Locator, type Page } from '@playwright/test'
import { groupKey } from '#build/release-notes/releases'
import { siteData } from '#build/site-data/site-data'
import { words } from '../content/words'

// The release filters (GLOSSARY: filter chip; plan rulings 8 and 9; design inventory row 43): one chip per group,
// mirrored as ?show=<group>; filtering hides the other groups and their rail links, and keeps the highlights. The f key
// focuses the first chip, and the off control beside the hint turns it off, remembered in localStorage['gf-filter-key'].

const { releases } = siteData()
const newest = releases[0]!
const groups = [...new Set(releases.flatMap(r => r.groups.map(g => groupKey(g.name))))]
const said = words.releaseNotes

const chips = (page: Page) => page.getByRole('group', { name: said.filters }).getByRole('button')
const chip = (page: Page, group: string) => page.locator(`[data-filter="${group}"]`)
const keyControl = (page: Page) => page.locator('[data-filter-key]')
/** Each element's key (its ttribute) and whether it shows, in page order. */
const keyed = (locator: Locator, attribute: string) =>
  locator.evaluateAll((els, name) => els.map(el => [el.getAttribute(name) ?? '', el.checkVisibility()] as [string, boolean]), attribute)
const shown = (page: Page) => keyed(page.locator('section[data-group]'), 'data-group')
const everyGroupShown = () => releases.flatMap(r => r.groups.map(g => [groupKey(g.name), true]))
const only = (group: string) => releases.flatMap(r => r.groups.map(g => [groupKey(g.name), groupKey(g.name) === group]))

async function showsAll(page: Page, query: string): Promise<void> {
  await page.goto(`/releases/${query}`)
  await expect(chip(page, 'all')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('[data-filter][aria-pressed="true"]')).toHaveCount(1)
  expect(await shown(page)).toEqual(everyGroupShown())
}

/** Presses `key` from the element at `at` (the h1 is clicked, the rest focused): no chip takes the focus. */
async function keepsFocus(page: Page, at: string, key: string): Promise<void> {
  if (at === 'h1') await page.locator(at).click()
  else await page.locator(at).focus()
  await page.keyboard.press(key)
  await expect(chips(page).first()).not.toBeFocused()
}

test.describe('the release filters at 1440', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('pressing FIXES presses it alone, hides every other group and its rail link, keeps the highlights, and writes ?show=fixes', async ({ page }) => {
    test.skip(!groups.includes('fixes'), 'no release has a Fixes group')
    await page.goto('/releases/')
    const entries = await page.evaluate(() => history.length)
    await chip(page, 'fixes').click()
    await expect(chip(page, 'fixes')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('[data-filter][aria-pressed="true"]')).toHaveCount(1)
    await expect.poll(() => shown(page)).toEqual(only('fixes'))
    const rail = page.locator(`article[id="v${newest.version}"] [data-release-rail] a[data-part]`)
    const links = await keyed(rail, 'data-part')
    expect(links.filter(([part]) => groups.includes(part))).toEqual(newest.groups.map(g => [groupKey(g.name), groupKey(g.name) === 'fixes']))
    expect(links.filter(([part]) => !groups.includes(part)).every(([, visible]) => visible)).toBe(true)
    if (newest.doc?.highlights.length) await expect(page.locator(`[id="v${newest.version}-highlights"]`)).toBeVisible()
    expect(new URL(page.url()).searchParams.get('show')).toBe('fixes')
    expect(await page.evaluate(() => history.length)).toBe(entries)
    // ALL shows every group again.
    await chip(page, 'all').click()
    await expect.poll(() => shown(page)).toEqual(everyGroupShown())
  })

  test('?show=FIXES loads Fixes alone; ?show=nope and an empty ?show= load ALL', async ({ page }) => {
    test.skip(!groups.includes('fixes'), 'no release has a Fixes group')
    await page.goto('/releases/?show=FIXES')
    await expect(chip(page, 'fixes')).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(() => shown(page)).toEqual(only('fixes'))
    await showsAll(page, '?show=nope')
    await showsAll(page, '?show=')
  })

  // Whatever the changelog's group names (release-please's "⚠ BREAKING CHANGES" or "Bug Fixes" among them), each
  // group's key is a slug: ?show=<key> loads it alone, and every id, rail link and picker option in the entries needs
  // no percent-encoding and lands on its part.
  test('every group loads alone from ?show=<its key>, and every part id and rail link is a slug that resolves', async ({ page }) => {
    await page.goto('/releases/')
    const anchors = await page.locator('.release-entry').evaluate(entry => ({
      ids: [...entry.querySelectorAll('[id]')].map(el => el.id),
      targets: [...entry.querySelectorAll<HTMLAnchorElement | HTMLOptionElement>('[data-release-rail] a[href^="#"], [data-release-rail] option')].map(el =>
        el instanceof HTMLAnchorElement ? el.hash.slice(1) : el.value.slice(1)
      )
    }))
    for (const id of anchors.ids) expect(id).toMatch(/^[a-z0-9.-]+$/)
    for (const target of anchors.targets) expect(anchors.ids).toContain(target)
    // One page at a time, in turn.
    await groups.reduce<Promise<void>>(async (before, group) => {
      await before
      await page.goto(`/releases/?show=${group}`)
      await expect(chip(page, group)).toHaveAttribute('aria-pressed', 'true')
      await expect.poll(() => shown(page)).toEqual(only(group))
    }, Promise.resolve())
  })

  test('INTERNAL opens its details', async ({ page }) => {
    test.skip(!groups.includes('internal'), 'no release has an Internal group')
    await page.goto('/releases/')
    await chip(page, 'internal').click()
    await expect(page.locator('section[data-group="internal"] details').first()).toHaveAttribute('open')
  })

  test('f focuses the first chip, but not from a field, a select or contenteditable, nor with a modifier held', async ({ page }) => {
    await page.goto('/releases/')
    // A field and an editable element, as a browser extension or a later page part might add.
    await page.evaluate(() => {
      const input = document.createElement('input')
      input.setAttribute('aria-label', 'a test field')
      input.dataset['testField'] = ''
      const editable = document.createElement('div')
      editable.contentEditable = 'true'
      editable.dataset['testEditable'] = ''
      document.querySelector('main')!.append(input, editable)
    })
    await keepsFocus(page, '[data-test-field]', 'f')
    await keepsFocus(page, '[data-test-editable]', 'f')
    await keepsFocus(page, 'h1', 'Control+f')
    await keepsFocus(page, 'h1', 'Alt+f')
    await keepsFocus(page, 'h1', 'Meta+f')
    await keepsFocus(page, 'h1', 'Shift+f')
    await page.locator('h1').click()
    await page.keyboard.press('f')
    await expect(chips(page).first()).toBeFocused()
    // A select inside the page (the rail's picker, shown here so it can take focus).
    await page.evaluate(() => {
      const select = document.querySelector<HTMLSelectElement>('[data-part-picker]')!
      select.style.display = 'block'
      select.focus()
    })
    await page.keyboard.press('f')
    await expect(page.locator('[data-part-picker]').first()).toBeFocused()
  })

  test('the off control turns f off, and a reload keeps it off', async ({ page }) => {
    await page.goto('/releases/')
    await expect(keyControl(page)).toHaveAttribute('aria-pressed', 'true')
    await keyControl(page).click()
    await expect(keyControl(page)).toHaveAttribute('aria-pressed', 'false')
    await page.locator('h1').click()
    await page.keyboard.press('f')
    await expect(chips(page).first()).not.toBeFocused()
    await page.reload()
    await expect(keyControl(page)).toHaveAttribute('aria-pressed', 'false')
    await page.locator('h1').click()
    await page.keyboard.press('f')
    await expect(chips(page).first()).not.toBeFocused()
    // And back on.
    await keyControl(page).click()
    await expect(keyControl(page)).toHaveAttribute('aria-pressed', 'true')
    await page.reload()
    await expect(keyControl(page)).toHaveAttribute('aria-pressed', 'true')
  })

  // The state is said once: aria-pressed carries it, so the name stays "f key" while the on/off word only shows.
  test('the off control keeps one name, "f key", and says its state through aria-pressed alone', async ({ page }) => {
    await page.goto('/releases/')
    await expect(keyControl(page)).toHaveAccessibleName(said.filterKey.label)
    await expect(keyControl(page)).toContainText(said.filterKey.on)
    await keyControl(page).click()
    await expect(keyControl(page)).toHaveAttribute('aria-pressed', 'false')
    await expect(keyControl(page)).toHaveAccessibleName(said.filterKey.label)
    await expect(page.getByRole('button', { name: said.filterKey.label, exact: true, pressed: false })).toBeVisible()
  })

  test('with localStorage throwing, the off control works for the visit and nothing is logged', async ({ page }) => {
    const errors: string[] = []
    page.on('console', message => {
      if (message.type() === 'error') errors.push(message.text())
    })
    page.on('pageerror', error => errors.push(error.message))
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        get() {
          throw new DOMException('blocked', 'SecurityError')
        }
      })
    })
    await page.goto('/releases/')
    await expect(keyControl(page)).toHaveAttribute('aria-pressed', 'true')
    await keyControl(page).click()
    await expect(keyControl(page)).toHaveAttribute('aria-pressed', 'false')
    await page.locator('h1').click()
    await page.keyboard.press('f')
    await expect(chips(page).first()).not.toBeFocused()
    expect(errors).toEqual([])
  })

  test('nothing animates on a chip press', async ({ page }) => {
    await page.goto('/releases/')
    const group = groups.at(-1)!
    await chip(page, group).click()
    await expect(chip(page, group)).toHaveAttribute('aria-pressed', 'true')
    const running = await page.evaluate(() =>
      document
        .getAnimations()
        .filter(a => a.playState === 'running')
        .map(a =>
          a.effect instanceof KeyframeEffect ? (a.effect.target?.closest('[data-filter-bar], section[data-group]') ? 'filters' : 'elsewhere') : 'other'
        )
    )
    expect(running.filter(where => where === 'filters')).toEqual([])
  })
})

// Below 1024 px the hint and the off control are not shown, so the f key is off too (WCAG 2.1.4): a zoomed desktop
// or a tablet with a keyboard is never given a one-key shortcut it cannot turn off.
test.describe('the release filters at 1000', () => {
  test.use({ viewport: { width: 1000, height: 800 } })

  test('f does nothing while its off control is hidden', async ({ page }) => {
    await page.goto('/releases/')
    await expect(chips(page).first()).toBeVisible()
    await expect(keyControl(page)).toBeHidden()
    await keepsFocus(page, 'h1', 'f')
  })
})

test.describe('the release filters without JavaScript', () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 1440, height: 900 } })

  test('show every group, even with ?show=', async ({ page }) => {
    await page.goto('/releases/?show=fixes')
    expect(await shown(page)).toEqual(everyGroupShown())
    await expect(page.locator('[data-filter-bar]')).toBeHidden()
  })
})
