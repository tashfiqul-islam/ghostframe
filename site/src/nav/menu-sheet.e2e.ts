import { expect, test, type Page } from '@playwright/test'

import { siteData } from '../../build/site-data/site-data'
import { words } from '../content/words'

const { version, repository } = siteData().facts
const { menu } = words.nav

const menuButton = (page: Page) => page.getByRole('navigation', { name: words.nav.label, exact: true }).locator('[data-menu-button]')
const sheet = (page: Page) => page.getByRole('dialog', { name: menu.title })
const pressTimes = (page: Page, key: string, times: number) =>
  Array.from({ length: times }).reduce<Promise<void>>(pressed => pressed.then(() => page.keyboard.press(key)), Promise.resolve())

test.describe('the menu sheet at 390', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('opens from the menu button as a modal dialog over the whole window', async ({ page }) => {
    await page.goto('/')
    const button = page.getByRole('button', { name: menu.open })
    await expect(button).toHaveAttribute('aria-expanded', 'false')
    await button.click()
    await expect(sheet(page)).toBeVisible()
    expect(await sheet(page).evaluate(dialog => dialog.matches(':modal'))).toBe(true)
    await expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(await sheet(page).boundingBox()).toEqual({ x: 0, y: 0, width: 390, height: 844 })
  })

  test('lists the four sections in rows of 64 px at least (68 as the export renders them), then Docs, Source and Install, and the hint', async ({ page }) => {
    await page.goto('/releases/')
    await menuButton(page).click()
    const rows = sheet(page).locator('[data-menu-row]')
    await expect(rows).toHaveCount(4)
    // offsetHeight: the layout height, while the rows still rise by transform as the sheet opens.
    const shown = await rows.evaluateAll(list =>
      list.map(row => ({
        href: row.getAttribute('href'),
        text: row.textContent.replaceAll(/\s+/g, ' ').trim(),
        height: row instanceof HTMLElement ? row.offsetHeight : 0
      }))
    )
    expect(shown).toEqual(words.nav.links.map(link => ({ href: link.href, text: `${link.n}${link.long ?? link.label}`, height: 68 })))
    // The current page is marked: aria-current and a gold square.
    await expect(rows.nth(3)).toHaveAttribute('aria-current', 'page')
    await expect(rows.nth(3).locator('[data-menu-mark]')).toHaveCSS('background-color', 'rgb(255, 200, 61)')
    await expect(sheet(page).getByRole('link', { name: words.nav.docs, exact: true })).toHaveAttribute('href', `${repository}/tree/main/docs`)
    await expect(sheet(page).getByRole('link', { name: words.nav.sourceShort, exact: true })).toHaveAttribute('href', repository)
    await expect(sheet(page).getByRole('link', { name: words.nav.install.label, exact: true }).last()).toHaveAttribute('href', words.nav.install.href)
    await expect(sheet(page).getByText(menu.hint)).toBeVisible()
    await expect(
      sheet(page)
        .getByRole('link', { name: words.nav.versionLabel.replace('{version}', version) })
        .last()
    ).toBeVisible()
  })

  test('sets its bar chip 24 px tall and its title 94 px down, 13 px tall, as the Nav board panel 05 does', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/releases/')
    await menuButton(page).click()
    const face = sheet(page)
      .getByRole('link', { name: words.nav.versionLabel.replace('{version}', version) })
      .first()
      .locator('span')
      .first()
    expect((await face.boundingBox())?.height).toBe(24)
    const title = await sheet(page).locator('#menu-sheet-title').boundingBox()
    expect({ y: title?.y, height: title?.height }).toEqual({ y: 94, height: 13 })
  })

  test('keeps its own scroll: on a short window it scrolls without chaining to the page under it', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 400 })
    await page.goto('/releases/')
    await menuButton(page).click()
    await expect(sheet(page)).toHaveCSS('overscroll-behavior-y', 'contain')
    expect(await sheet(page).evaluate(dialog => dialog.scrollHeight > dialog.clientHeight && getComputedStyle(dialog).overflowY)).toBe('auto')
  })

  test('keeps Tab inside, closes on Esc and returns focus to the menu button', async ({ page }) => {
    await page.goto('/')
    await menuButton(page).click()
    await expect(sheet(page)).toBeVisible()
    // Each focus Tab lands on is marked i (inside the sheet) or o; leaving the document marks nothing.
    await sheet(page).evaluate(dialog => {
      dialog.dataset['trail'] = ''
      document.addEventListener('focusin', () => (dialog.dataset['trail'] += dialog.contains(document.activeElement) ? 'i' : 'o'))
    })
    await pressTimes(page, 'Tab', 16)
    await expect(sheet(page)).toHaveAttribute('data-trail', 'i'.repeat(16))
    await page.keyboard.press('Escape')
    await expect(sheet(page)).toBeHidden()
    await expect(menuButton(page)).toBeFocused()
    await expect(menuButton(page)).toHaveAttribute('aria-expanded', 'false')
  })

  test('opens from the keyboard with Enter or Space, and the close button closes it', async ({ page }) => {
    await page.goto('/')
    await menuButton(page).focus()
    await page.keyboard.press('Enter')
    await expect(sheet(page)).toBeVisible()
    await sheet(page).getByRole('button', { name: menu.close }).click()
    await expect(sheet(page)).toBeHidden()
    await expect(menuButton(page)).toBeFocused()
    await page.keyboard.press(' ')
    await expect(sheet(page)).toBeVisible()
  })

  test('closes when one of its links is followed on the same page, leaving the page at the section', async ({ page }) => {
    await page.goto('/')
    // Room to scroll on the short landing page, so the section can reach the top of the window.
    await page.locator('main').evaluate(main => (main.style.paddingBottom = '4000px'))
    await menuButton(page).click()
    await sheet(page).locator('[data-menu-row]').first().click()
    await expect(sheet(page)).toBeHidden()
    await expect(page).toHaveURL(/\/#cockpit$/)
    await expect(menuButton(page)).toBeFocused()
    const top = await page.locator('section#cockpit').evaluate(section => Math.round(section.getBoundingClientRect().top + scrollY))
    expect(top).toBeGreaterThan(0)
    expect(await page.evaluate(() => Math.round(scrollY))).toBe(top)
  })

  test.describe('without JavaScript', () => {
    test.use({ javaScriptEnabled: false })

    test('the menu button is a link to the footer link list', async ({ page }) => {
      await page.goto('/')
      await expect(menuButton(page)).toHaveAttribute('href', '#site-menu')
    })
  })
})
