import { afterAll, describe, expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { inlineScripts, siteHeaders } from './headers'
import { removeTemp, tempDir } from '../../tests/temp-dir'

afterAll(removeTemp)

function distWith(files: Record<string, string>): string {
  const dist = tempDir('dist-')
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dist, path)), { recursive: true })
    writeFileSync(join(dist, path), content)
  }
  return dist
}
const sha = (s: string) => `'sha256-${createHash('sha256').update(s).digest('base64')}'`

test('inlineScripts returns the body of every script without a src, in page order', () => {
  const html = '<script>a()</script><script src="/_astro/x.js"></script><script type="module" data-x>\nb()\n</script>'
  expect(inlineScripts(html)).toEqual(['a()', '\nb()\n'])
})

describe('JSON-LD is not an inline script', () => {
  const ld = '{"@context":"https://schema.org","@type":"SoftwareApplication"}'
  const page = `<script type="application/ld+json">${ld}</script><script type="module">a()</script>`

  test('inlineScripts leaves it out, so the script budget counts no bytes of it', () => {
    expect(inlineScripts(page)).toEqual(['a()'])
  })

  test('inlineScripts skips JSON data in any case, quote or attribute order, and keeps every other type', () => {
    const html = [
      `<script id="ld" type='application/LD+JSON'>${ld}</script>`,
      '<script type="application/json" data-x>{"a":1}</script>',
      '<script type="application/javascript">b()</script>',
      '<script type="importmap">{"imports":{}}</script>'
    ].join('')
    expect(inlineScripts(html)).toEqual(['b()', '{"imports":{}}'])
  })

  // A data-type attribute is not the script's type: a script that says data-type="application/json" still runs, so the
  // CSP must hash it and the budget count it (fix wave item 13).
  test('inlineScripts keeps a script whose only JSON type is a data-type attribute', () => {
    expect(inlineScripts('<script data-type="application/json">c()</script>')).toEqual(['c()'])
  })

  test('the CSP adds no hash for it', () => {
    const csp = /Content-Security-Policy: (.+)/.exec(siteHeaders(distWith({ 'index.html': page })))?.[1] ?? ''
    expect(csp).toContain(`script-src 'self' ${sha('a()')};`)
    expect(csp).not.toContain(sha(ld))
  })
})

describe('siteHeaders', () => {
  const dist = distWith({
    'index.html': '<style>a{color:red}</style><script type="module">import "./x"</script><script src="/_astro/a.js"></script>',
    '404.html': '<style>b{color:blue}</style>'
  })
  const headers = siteHeaders(dist)
  const csp = /Content-Security-Policy: (.+)/.exec(headers)?.[1] ?? ''

  test('allows each inline script and style by its hash, and nothing inline otherwise', () => {
    expect(csp).toContain(`script-src 'self' ${sha('import "./x"')}`)
    expect(csp).toContain(`style-src 'self' ${sha('a{color:red}')} ${sha('b{color:blue}')}`)
    expect(csp).not.toContain('unsafe-inline')
  })

  test('refuses framing, plugins and foreign bases', () => {
    expect(csp).toContain("default-src 'self'")
    expect(csp).toContain("frame-ancestors 'none'")
    expect(csp).toContain("object-src 'none'")
    expect(csp).toContain("base-uri 'self'")
  })

  // Cloudflare joins a header two rules both set, so /* sets no Cache-Control: the assets default already revalidates.
  test('caches hashed build files for a year and leaves everything else on the revalidating default', () => {
    expect(headers).toContain('/_astro/*\n  Cache-Control: public, max-age=31536000, immutable')
    expect(headers.match(/Cache-Control/g)).toHaveLength(1)
  })

  test('sends the other security headers on every response', () => {
    for (const h of [
      'X-Content-Type-Options: nosniff',
      'Referrer-Policy: strict-origin-when-cross-origin',
      'Cross-Origin-Opener-Policy: same-origin',
      'Permissions-Policy: camera=(), microphone=(), geolocation=()'
    ]) {
      expect(headers).toContain(`  ${h}`)
    }
  })

  test('names the content type of robots.txt and the sitemap', () => {
    expect(headers).toContain('/robots.txt\n  Content-Type: text/plain; charset=utf-8')
    expect(headers).toContain('/sitemap.xml\n  Content-Type: application/xml')
  })

  // Cloudflare's assets serve a .txt as `text/plain` with no charset; a rule per text file the site ships adds it.
  test('names the UTF-8 charset of llms.txt and the font licences', () => {
    expect(headers).toContain('/llms.txt\n  Content-Type: text/plain; charset=utf-8')
    expect(headers).toContain('/fonts/OFL-*.txt\n  Content-Type: text/plain; charset=utf-8')
  })

  // wrangler types each asset by its extension at upload (getContentType: mime's type, plus a charset on text/*), so
  // .xml would answer application/xml; a _headers rule replaces that type for the feed.
  test("names the feed's Atom type", () => {
    expect(headers).toContain('/releases/feed.xml\n  Content-Type: application/atom+xml; charset=utf-8')
  })

  // RFC 7763: Markdown is text/markdown; the default for an unknown extension would make a browser download it.
  test("names the Markdown copies' content type", () => {
    expect(headers).toContain('/index.md\n  Content-Type: text/markdown; charset=utf-8')
    expect(headers).toContain('/releases/index.md\n  Content-Type: text/markdown; charset=utf-8')
  })

  test('fails when the CSP outgrows one _headers line (2,000 characters)', () => {
    const many = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`p${i}.html`, `<script type="module">s${i}</script>`]))
    expect(() => siteHeaders(distWith(many))).toThrow(/the CSP is \d+ characters; a _headers line holds 2,000/)
  })
})
