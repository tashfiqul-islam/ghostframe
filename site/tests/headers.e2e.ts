import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { builtPages } from '#build/page-text/pages'

const dist = join(import.meta.dirname, '..', 'dist')
const written = /Content-Security-Policy: (.+)/.exec(readFileSync(join(dist, '_headers'), 'utf8'))?.[1]

test('the CSP the build wrote allows nothing inline by name', () => {
  expect(written).toBeDefined()
  expect(written).not.toContain('unsafe-inline')
})

for (const path of builtPages(dist)) {
  test(`${path} is served under the CSP the build wrote`, async ({ request }) => {
    const response = await request.get(path)
    expect(response.headers()['content-security-policy']).toBe(written)
  })

  test(`${path} loads under that CSP without a violation`, async ({ page }) => {
    const violations: string[] = []
    page.on('console', message => {
      if (message.type() === 'error') violations.push(message.text())
    })
    await page.addInitScript(() => {
      document.addEventListener('securitypolicyviolation', e => console.error(`CSP violation: ${e.violatedDirective} ${e.blockedURI}`))
    })
    await page.goto(path)
    await page.waitForLoadState('networkidle')
    if (path === '/') await page.locator('[data-copy]').first().click()
    expect(violations).toEqual([])
  })
}
