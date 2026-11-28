import { expect, test, type Page } from '@playwright/test'

const switchButton = (page: Page) => page.getByRole('button', { name: /ambient motion/i })

test.describe('the ambient motion switch', () => {
  test('starts on, and turning it off sets the attribute, the state and the label', async ({ page }) => {
    await page.goto('/')
    const button = switchButton(page)
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    await expect(button).toContainText('on')
    await expect(page.locator('html')).not.toHaveAttribute('data-motion', 'off')
    await button.click()
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'off')
    await expect(button).toHaveAttribute('aria-pressed', 'false')
    await expect(button).toContainText('off')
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

  test.describe('without JavaScript', () => {
    test.use({ javaScriptEnabled: false })
    test('the switch is not shown', async ({ page }) => {
      await page.goto('/')
      await expect(switchButton(page)).toBeHidden()
    })
  })
})
