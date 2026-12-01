import { expect, test, type Locator, type Page } from '@playwright/test'

import { siteData } from '#build/site-data/site-data'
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

  test('draws the lockup 124 x 32 at x = 80 and starts the link track at x = 260, as Page-1440-a does', async ({ page }) => {
    await page.goto('/')
    const nav = topNav(page)
    expect(await nav.getByRole('link', { name: words.nav.home }).locator('img').boundingBox()).toEqual({ x: 80, y: 24, width: 124, height: 32 })
    expect((await nav.locator('[data-nav-track]').boundingBox())?.x).toBe(260)
  })

  test('draws the frame corners as Page-1440-a does: 7 px arms of a 1 px gold stroke, 1 px outside the frame', async ({ page }) => {
    await page.goto('/releases/')
    const frame = frameOf(topNav(page))
    const box = await frame.boundingBox()
    if (!box) throw new Error('the nav frame has no box')
    const corners = await frame.locator('[data-corner]').evaluateAll(list =>
      list.map(corner => {
        const r = corner.getBoundingClientRect()
        const style = getComputedStyle(corner)
        return { x: r.x, y: r.y, width: r.width, height: r.height, stroke: [style.borderTopWidth, style.borderBottomWidth].find(w => w !== '0px') }
      })
    )
    // The frame rests on Releases, 120 x 40: the board's corners are 6 px boxes with 1.5 px borders, drawn 7 px.
    const at = (x: number, y: number) => ({ x: box.x + x, y: box.y + y, width: 7, height: 7, stroke: '1px' })
    expect(corners).toEqual([at(-1, -1), at(114, -1), at(-1, 34), at(114, 34)])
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

  // Fix wave item 32: the frame's first placement waits for the first frame; a hover or a focus that comes sooner keeps
  // the frame where it took it, rather than snapping back to the current link (or, on the landing page, away).
  for (const how of ['hover', 'focus'] as const) {
    test(`a ${how} before the first frame keeps the frame on its link`, async ({ page }) => {
      // Holds the head script's first-frame callback until the test lets it go.
      await page.addInitScript(() => {
        const raf = window.requestAnimationFrame.bind(window)
        window.requestAnimationFrame = callback => {
          window.requestAnimationFrame = raf
          addEventListener('release-first-frame', () => raf(callback), { once: true })
          return 0
        }
      })
      await page.goto('/')
      await expect(page.locator('html')).not.toHaveAttribute('data-painted')
      const nav = topNav(page)
      const link = linkOf(nav, nameOf(words.nav.links[1]!))
      if (how === 'hover') await link.hover()
      else await link.focus()
      await expect.poll(() => frameOn(nav, link)).toEqual(resting)
      await page.evaluate(() => dispatchEvent(new Event('release-first-frame')))
      await expect(page.locator('html')).toHaveAttribute('data-painted', '')
      expect(await frameOn(nav, link)).toEqual(resting)
    })
  }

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

  test('draws the lockup 101 x 26 and the version chip as Page-390-a does: 66.6 x 24, a 1 px Border outline', async ({ page }) => {
    await page.goto('/')
    const nav = topNav(page)
    const lockup = await nav.getByRole('link', { name: words.nav.home }).locator('img').boundingBox()
    expect({ x: lockup?.x, width: lockup?.width, height: lockup?.height }).toEqual({ x: 20, width: 101, height: 26 })
    const face = nav
      .getByRole('link', { name: words.nav.versionLabel.replace('{version}', version) })
      .locator('span')
      .first()
    const box = await face.boundingBox()
    expect({ x: box && Math.round(box.x * 10) / 10, width: box && Math.round(box.width * 10) / 10, height: box?.height }).toEqual({
      x: 261.4,
      width: 66.6,
      height: 24
    })
    await expect(face).toHaveCSS('border-top', '1px solid rgb(42, 42, 52)')
  })
})

test.describe('the nav frame at load', () => {
  // Ten loads at once with the page's stylesheet 400 ms late (a slow link, a busy machine), each recording every
  // transition a nav frame starts from before the page parses: at load the frame only jumps to its rest.
  // @timing: its ten contexts run alone, after the other browser tests (playwright.config.ts).
  test('starts no transition at load, its stylesheet late', { tag: '@timing' }, async ({ browser, baseURL }) => {
    if (!baseURL) throw new Error('playwright.config.ts names no baseURL')
    const load = async () => {
      const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } })
      const page = await context.newPage()
      await page.addInitScript(() => {
        document.addEventListener(
          'transitionrun',
          event => {
            if (!(event.target instanceof Element) || !event.target.matches('[data-nav-frame]')) return
            const root = document.documentElement
            root.dataset['frameTransitions'] = `${root.dataset['frameTransitions'] ?? ''}${event.propertyName} `
          },
          true
        )
      })
      // Its styles are first-viewport styles, inline in the page (stack.md, render path): only a late page brings them
      // late, so the page is what waits; while they arrive with its markup, the hazard this guards stays shut.
      await page.route(
        url => url.pathname === '/',
        async route => {
          await new Promise(resolve => setTimeout(resolve, 400))
          await route.continue()
        }
      )
      await page.goto('/')
      await page.waitForTimeout(600)
      const seen = await page.locator('html').getAttribute('data-frame-transitions')
      await context.close()
      return seen
    }
    expect(await Promise.all(Array.from({ length: 10 }, load))).toEqual(Array.from({ length: 10 }, () => null))
  })
})
