import { expect, test, type Locator, type Page } from '@playwright/test'

import { siteData } from '../../build/site-data/site-data'
import { words } from '../content/words'

const { version, repository } = siteData().facts

const topNav = (page: Page) => page.getByRole('navigation', { name: words.nav.label, exact: true })
const frameOf = (nav: Locator) => nav.locator('[data-nav-frame]')
/** A track link's name: its number and label, as it reads (Label in Name). */
const nameOf = (link: { n: string; label: string }) => `${link.n} ${link.label}`
const linkOf = (nav: Locator, label: string) => nav.getByRole('link', { name: label, exact: true }).first()

/** The frame's box, and whether it is shown, against a link's box: the frame sits exactly on the link. */
async function frameOn(nav: Locator, link: Locator) {
  const [frame, target] = await Promise.all([frameOf(nav).boundingBox(), link.boundingBox()])
  const opacity = await frameOf(nav).evaluate(el => getComputedStyle(el).opacity)
  return { opacity, x: Math.round(frame!.x - target!.x), width: Math.round(frame!.width - target!.width) }
}
const resting = { opacity: '1', x: 0, width: 0 }

test.describe('the nav at 1440', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('is an 80 px band: the lockup, four numbered links of 112, 144, 112 and 120 px, the version, Docs, Source and Install', async ({ page }) => {
    await page.goto('/')
    const nav = topNav(page)
    expect((await nav.boundingBox())?.height).toBe(80)
    const widths = await Promise.all(words.nav.links.map(async link => (await linkOf(nav, nameOf(link)).boundingBox())?.width))
    expect(widths).toEqual([112, 144, 112, 120])
    expect(await Promise.all(words.nav.links.map(link => linkOf(nav, nameOf(link)).getAttribute('href')))).toEqual(words.nav.links.map(link => link.href))
    await expect(nav.getByRole('link', { name: words.nav.home })).toHaveAttribute('href', '/')
    await expect(nav.getByRole('link', { name: words.nav.versionLabel.replace('{version}', version) })).toHaveText(`v${version}`)
    await expect(nav.getByRole('link', { name: words.nav.docs })).toHaveAttribute('href', `${repository}/tree/main/docs`)
    await expect(nav.getByRole('link', { name: words.nav.source })).toHaveAttribute('href', repository)
    await expect(nav.getByRole('link', { name: words.nav.install.label, exact: true }).last()).toHaveAttribute('href', words.nav.install.href)
  })

  test('marks no link current on the landing page, and shows no frame there', async ({ page }) => {
    await page.goto('/')
    await expect(topNav(page).locator('a[aria-current]')).toHaveCount(0)
    await expect(frameOf(topNav(page))).toHaveCSS('opacity', '0')
  })

  test('slides the frame to the link under the pointer, in 240 ms', async ({ page }) => {
    await page.goto('/')
    const nav = topNav(page)
    const link = linkOf(nav, nameOf(words.nav.links[1]!))
    await link.hover()
    await expect(frameOf(nav)).toHaveCSS('transition-duration', '0.24s, 0.14s')
    await expect.poll(() => frameOn(nav, link)).toEqual(resting)
  })

  test('jumps the frame to a link focused from the keyboard, with no transition', async ({ page }) => {
    await page.goto('/')
    const nav = topNav(page)
    const link = linkOf(nav, nameOf(words.nav.links[2]!))
    await nav.getByRole('link', { name: words.nav.home }).focus()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await expect(link).toBeFocused()
    await expect(frameOf(nav)).toHaveCSS('transition-duration', '0s')
    expect(await frameOn(nav, link)).toEqual(resting)
  })

  test('on the release notes, rests on Releases, whose number is gold, and returns there when the pointer leaves', async ({ page }) => {
    await page.goto('/releases/')
    const nav = topNav(page)
    const current = linkOf(nav, nameOf(words.nav.links[3]!))
    await expect(current).toHaveAttribute('aria-current', 'page')
    await expect(nav.locator('a[aria-current]')).toHaveCount(1)
    await expect(current.locator('[aria-hidden="true"]')).toHaveCSS('color', 'rgb(255, 200, 61)')
    expect(await frameOn(nav, current)).toEqual(resting)
    const other = linkOf(nav, nameOf(words.nav.links[0]!))
    await other.hover()
    await expect.poll(() => frameOn(nav, other)).toEqual(resting)
    await page.mouse.move(700, 600)
    await expect.poll(() => frameOn(nav, current)).toEqual(resting)
  })

  test('hides the frame again when the pointer leaves on a page with no current link', async ({ page }) => {
    await page.goto('/')
    const nav = topNav(page)
    await linkOf(nav, nameOf(words.nav.links[0]!)).hover()
    await expect(frameOf(nav)).toHaveCSS('opacity', '1')
    await page.mouse.move(700, 600)
    await expect(frameOf(nav)).toHaveCSS('opacity', '0')
  })

  test.describe('without JavaScript', () => {
    test.use({ javaScriptEnabled: false })

    test('the frame rests on the current link', async ({ page }) => {
      await page.goto('/releases/')
      const nav = topNav(page)
      expect(await frameOn(nav, linkOf(nav, nameOf(words.nav.links[3]!)))).toEqual(resting)
    })
  })
})

test.describe('the nav at 390', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('is a 56 px bar: the lockup, the version chip and the menu button, with the links in the menu sheet', async ({ page }) => {
    await page.goto('/')
    const nav = topNav(page)
    expect((await nav.boundingBox())?.height).toBe(56)
    await expect(nav.getByRole('link', { name: words.nav.home })).toBeVisible()
    await expect(nav.getByRole('link', { name: words.nav.versionLabel.replace('{version}', version) })).toBeVisible()
    await expect(nav.getByRole('button', { name: words.nav.menu.open })).toBeVisible()
    await expect(linkOf(nav, nameOf(words.nav.links[0]!))).toBeHidden()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  })
})
