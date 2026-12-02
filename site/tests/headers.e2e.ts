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

// RFC 7763: without its own Content-Type rule, an unknown extension would make a browser download the copy.
test('/releases/index.md answers as Markdown', async ({ request }) => {
  const response = await request.get('/releases/index.md')
  expect(response.status()).toBe(200)
  expect(response.headers()['content-type']).toBe('text/markdown; charset=utf-8')
})

// The edge types .xml as application/xml (wrangler, tests/content-type.ts); the feed's own _headers rule makes it Atom.
test('/releases/feed.xml answers as Atom', async ({ request }) => {
  const response = await request.get('/releases/feed.xml')
  expect(response.status()).toBe(200)
  expect(response.headers()['content-type']).toBe('application/atom+xml; charset=utf-8')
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
