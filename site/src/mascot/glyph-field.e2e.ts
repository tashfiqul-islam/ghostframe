import { expect, test, type Page } from '@playwright/test'

/** Loads the landing page, scrolls the footer into view, and returns every page error raised until the field is ready. */
async function paintFooterField(page: Page): Promise<string[]> {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('/')
  await page.getByRole('contentinfo').scrollIntoViewIfNeeded()
  await expect(page.locator('html')).toHaveAttribute('data-field-ready', '1')
  return errors
}

test.describe('the glyph field waits only for its own font', () => {
  test('paints when the local fallback face is unavailable on the machine (no Courier New, as on Linux)', async ({ page }) => {
    await page.route(
      url => url.pathname.endsWith('.css'),
      async route => {
        const response = await route.fetch()
        const css = (await response.text()).replace(/local\(Courier New\),\s*local\(CourierNewPSMT\)/, 'local(No Such Face Anywhere)')
        await route.fulfill({ response, body: css })
      }
    )
    expect(await paintFooterField(page)).toEqual([])
  })

  test('paints in the browser fallback face when the JetBrains Mono download fails', async ({ page }) => {
    await page.route('**/fonts/jetbrains-mono.woff2', route => route.abort())
    expect(await paintFooterField(page)).toEqual([])
  })
})
