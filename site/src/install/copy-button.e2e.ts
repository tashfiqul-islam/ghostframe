import { expect, test } from '@playwright/test'

import { siteData } from '#build/site-data/site-data'
import { words } from '../content/words'

const command = siteData().facts.commands.find(c => c.startsWith('/plugin install'))
const { copy } = words

test.describe('the copy button', () => {
  test('is idle until pressed', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('button', { name: copy.label })).toHaveText(copy.idle)
  })

  test('copies the command, says so, and returns to idle after 1.2 s', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.goto('/')
    const button = page.getByRole('button', { name: copy.label })
    await button.click()
    await expect(button).toHaveText(copy.copied)
    await expect(page.getByRole('status')).toHaveText(copy.saidCopied)
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(command)
    await expect(button).toHaveText(copy.idle, { timeout: 2000 })
  })

  test('pressed again while copied, stays copied for a full 1.2 s from the second press', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.clock.install()
    await page.goto('/')
    const button = page.getByRole('button', { name: copy.label })
    await button.click()
    await expect(button).toHaveText(copy.copied)
    await page.clock.runFor(1000)
    await button.click()
    await expect(button).toHaveText(copy.copied)
    // The first press's 1.2 s has passed; the second's has not.
    await page.clock.runFor(400)
    await expect(button).toHaveText(copy.copied)
    await page.clock.runFor(900)
    await expect(button).toHaveText(copy.idle)
  })

  test('selects the command when the clipboard refuses, and says how to copy it', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new DOMException('denied', 'NotAllowedError')) } })
    })
    await page.goto('/')
    await page.getByRole('button', { name: copy.label }).click()
    await expect(page.getByRole('button', { name: copy.label })).toHaveText(copy.blocked)
    await expect(page.getByRole('status')).toHaveText(copy.saidBlocked)
    expect(await page.evaluate(() => getSelection()?.toString())).toBe(command)
  })

  test('takes its words from the page and fails loudly when one is missing', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.route(
      url => url.pathname === '/',
      async route => {
        const response = await route.fetch()
        const html = await response.text()
        await route.fulfill({ response, body: html.replace(/(<button[^>]*data-copy[^>]*?) data-copied="[^"]*"/, '$1') })
      }
    )
    await page.goto('/')
    const error = page.waitForEvent('pageerror')
    await page.getByRole('button', { name: copy.label }).click()
    expect((await error).message).toContain('data-copied')
  })
})
