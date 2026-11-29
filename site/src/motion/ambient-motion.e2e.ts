import { expect, test, type Page } from '@playwright/test'

import { words } from '../content/words'

const { motionSwitch, motionOn, motionOff } = words.footer
const label = (state: string) => `${motionSwitch} · ${state}`

const switchButton = (page: Page) => page.locator('[data-motion-switch]')

test.describe('the ambient motion switch', () => {
  test('starts on, and turning it off sets the attribute, the state and the label', async ({ page }) => {
    await page.goto('/')
    const button = switchButton(page)
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    await expect(button).toHaveText(label(motionOn))
    await expect(page.locator('html')).not.toHaveAttribute('data-motion', 'off')
    await button.click()
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'off')
    await expect(button).toHaveAttribute('aria-pressed', 'false')
    await expect(button).toHaveText(label(motionOff))
  })

  test('answers a press as Page-390-b and the Footer board mark it (press): scale 0.97 in 140 ms, none under reduced motion', async ({ page }) => {
    await page.goto('/')
    const button = switchButton(page)
    await expect(button).toHaveCSS('transition', 'transform 0.14s cubic-bezier(0.2, 0.8, 0.2, 1)')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect(button).toHaveCSS('transition-duration', '0s')
  })

  test('on hover brightens its border and text, as the boards style every button (button:hover)', async ({ page }) => {
    await page.goto('/')
    const button = switchButton(page)
    await expect(button).toHaveCSS('border-top-color', 'rgb(42, 42, 52)')
    await button.hover()
    await expect(button).toHaveCSS('border-top-color', 'rgb(58, 58, 71)')
    await expect(button).toHaveCSS('color', 'rgb(236, 234, 242)')
  })

  // The e2e server sends dist/_headers (tests/serve.ts), so this runs under the shipped CSP: a blocked inline head
  // script or module would log a violation as a console error.
  test('runs under the shipped CSP through a load, a toggle and a reload with the choice stored, with no violation', async ({ page }) => {
    const errors: string[] = []
    page.on('console', message => {
      if (message.type() === 'error') errors.push(message.text())
    })
    page.on('pageerror', error => errors.push(error.message))
    await page.goto('/')
    await switchButton(page).click()
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'off')
    await expect(switchButton(page)).toHaveText(label(motionOff))
    expect(errors).toEqual([])
  })

  test('keeps the choice across a reload, with the attribute set before first paint', async ({ page }) => {
    await page.goto('/')
    await switchButton(page).click()
    await page.reload({ waitUntil: 'commit' })
    // The head script runs before the body parses, so the attribute is there as soon as the document is.
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'off')
    await expect(switchButton(page)).toHaveAttribute('aria-pressed', 'false')
    await switchButton(page).click()
    await expect(page.locator('html')).not.toHaveAttribute('data-motion', 'off')
    await page.reload()
    await expect(switchButton(page)).toHaveAttribute('aria-pressed', 'true')
  })

  test('still toggles for the visit when storage is blocked, with no console error', async ({ page }) => {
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
    await page.goto('/')
    await switchButton(page).click()
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'off')
    await expect(switchButton(page)).toHaveAttribute('aria-pressed', 'false')
    expect(errors).toEqual([])
  })

  test('stops animations and transitions on what is marked ambient, and on nothing else', async ({ page }) => {
    await page.goto('/')
    await switchButton(page).click()
    const styles = await page.evaluate(() => {
      const sheet = new CSSStyleSheet()
      sheet.replaceSync('@keyframes k { to { opacity: 0 } } .t { animation: k 1s infinite; transition: opacity 1s }')
      document.adoptedStyleSheets.push(sheet)
      const [ambient, plain] = [true, false].map(isAmbient => {
        const element = document.createElement('i')
        element.className = 't'
        if (isAmbient) element.dataset['ambient'] = ''
        document.body.append(element)
        const { animationName, transitionProperty } = getComputedStyle(element)
        return { animationName, transitionProperty }
      })
      return { ambient, plain }
    })
    expect(styles.ambient).toEqual({ animationName: 'none', transitionProperty: 'none' })
    expect(styles.plain).toEqual({ animationName: 'k', transitionProperty: 'opacity' })
  })

  /** Opens / with its HTML changed by `edit`, and returns the first uncaught error the page throws. */
  const firstError = async (page: Page, edit: (html: string) => string): Promise<string> => {
    await page.route(
      url => url.pathname === '/',
      async route => {
        const response = await route.fetch()
        await route.fulfill({ response, body: edit(await response.text()) })
      }
    )
    const error = page.waitForEvent('pageerror')
    await page.goto('/')
    return (await error).message
  }

  test('fails loudly when the switch lacks its off word, instead of showing an empty state', async ({ page }) => {
    expect(await firstError(page, html => html.replace(/ data-off="[^"]*"/, ''))).toContain('data-off')
  })

  test('fails loudly when its script finds no switch', async ({ page }) => {
    expect(await firstError(page, html => html.replace('data-motion-switch', 'data-gone'))).toContain('[data-motion-switch]')
  })

  test.describe('without JavaScript', () => {
    test.use({ javaScriptEnabled: false })
    test('the switch is not shown', async ({ page }) => {
      await page.goto('/')
      await expect(switchButton(page)).toBeHidden()
    })
  })
})
