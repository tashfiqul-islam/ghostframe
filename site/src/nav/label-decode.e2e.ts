import { expect, test, type Page } from '@playwright/test'

import { words } from '../content/words'

const { n, label } = words.nav.links[1]!
// The link's fixed name: its number and label (Label in Name).
const name = `${n} ${label}`
const link = (page: Page) => page.getByRole('navigation', { name: words.nav.label, exact: true }).getByRole('link', { name, exact: true })

/** Records every text the link's label shows, with the link's name, from now on: one `name<TAB>text` line each, kept
    on the link (outside the label the observer watches). */
async function record(page: Page) {
  await link(page).evaluate(a => {
    const shown = a.querySelector('[data-label]')
    if (!shown) throw new Error('no [data-label]')
    a.dataset['seen'] = ''
    new MutationObserver(() => {
      const line = `${a.getAttribute('aria-label')}\t${shown.textContent}`
      a.dataset['seen'] = a.dataset['seen'] ? `${a.dataset['seen']}\n${line}` : line
    }).observe(shown, { childList: true, characterData: true, subtree: true })
  })
}
async function seen(page: Page): Promise<string[][]> {
  const value = await link(page).getAttribute('data-seen')
  if (value === null) throw new Error('record() was not called')
  return value === '' ? [] : value.split('\n').map(line => line.split('\t'))
}
test.describe('the label decode', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('resolves the label left to right from the glyph set on pointer enter, keeping its name and ending on the label', async ({ page }) => {
    await page.goto('/')
    await record(page)
    await link(page).hover()
    const final = label.toUpperCase()
    await expect.poll(async () => (await seen(page)).at(-1)).toEqual([name, final])
    const entries = await seen(page)
    // Four frames, 30 ms apart: three scrambled frames, then the label. The name never changes.
    expect(entries.map(([shownName]) => shownName)).toEqual([name, name, name, name])
    const frames = entries.map(([, text]) => text ?? '')
    expect(frames.map(text => text.length)).toEqual([final.length, final.length, final.length, final.length])
    frames.slice(0, 3).forEach((text, i) => {
      const kept = Math.ceil((final.length * (i + 1)) / 4)
      expect(text.slice(0, kept)).toBe(final.slice(0, kept))
      const rest = text.slice(kept).split('')
      expect(rest.every((char, j) => (final.charAt(kept + j) === ' ' ? char === ' ' : '/\\|-_=+x#'.includes(char)))).toBe(true)
    })
    await expect(link(page)).toHaveAttribute('aria-label', name)
  })

  test('never runs under reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    await record(page)
    await link(page).hover()
    await page.waitForTimeout(200)
    expect(await seen(page)).toEqual([])
    await expect(link(page).locator('[data-label]')).toHaveText(label.toUpperCase())
  })

  test('never runs with ambient motion off', async ({ page }) => {
    await page.goto('/')
    await page.locator('[data-motion-switch]').click()
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'off')
    await record(page)
    await link(page).hover()
    await page.waitForTimeout(200)
    expect(await seen(page)).toEqual([])
  })

  test.describe('with a coarse pointer', () => {
    test.use({ hasTouch: true, isMobile: true })

    test('never runs on a nav link', async ({ page }) => {
      await page.goto('/')
      await record(page)
      await link(page).dispatchEvent('pointerenter')
      await page.waitForTimeout(200)
      expect(await seen(page)).toEqual([])
    })
  })

  test('never runs from the keyboard', async ({ page }) => {
    await page.goto('/')
    await record(page)
    await link(page).focus()
    await page.waitForTimeout(200)
    expect(await seen(page)).toEqual([])
  })
})
