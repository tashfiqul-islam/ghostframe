// Firefox and Safari under the render path (ADR 0033), run on demand in Playwright's Firefox and WebKit
// (`mise run e2e-engines`), never in CI. Chrome holds back the content after a body stylesheet until it loads; this
// checks the other two engines never show a below-fold section before its stylesheet has applied: on screen means laid
// out in the viewport and painted, not hidden (visibility, content-visibility) and not transparent (opacity).
import { expect, test } from '@playwright/test'
import { join } from 'node:path'
import { builtPages } from '#build/page-text/pages'

const dist = join(import.meta.dirname, '..', 'dist')
// The first family of --sans and of --mono (src/styles/tokens.css): a section in either is styled by the site.
const SITE_FONTS = new Set(['Hanken Grotesk', 'JetBrains Mono'])

/** What a below-fold section looked like the first frame any of it was on screen. */
interface Seen {
  section: string
  loaded: boolean
  font: string
}

declare global {
  interface Window {
    seen: Seen[]
    loading: boolean
  }
}

for (const path of builtPages(dist)) {
  test(`${path} loads with no console error, no CSP violation, and each below-fold section styled when first shown`, async ({ page }) => {
    const errors: string[] = []
    page.on('console', message => {
      if (message.type() === 'error') errors.push(message.text())
    })
    page.on('pageerror', error => errors.push(error.message))
    // Each stylesheet arrives 300 ms late, so a section the engine draws before its stylesheet applies is on screen
    // long enough to be seen.
    await page.route('**/_astro/*.css', async route => {
      await new Promise(resolve => setTimeout(resolve, 300))
      await route.continue()
    })
    await page.addInitScript(() => {
      document.addEventListener('securitypolicyviolation', e => console.error(`CSP violation: ${e.violatedDirective} ${e.blockedURI}`))
      const loaded = new WeakSet<EventTarget>()
      // load does not bubble; a capturing listener on the document hears every link's.
      document.addEventListener('load', e => loaded.add(e.target!), true)
      window.seen = []
      window.loading = true
      addEventListener('load', () => (window.loading = false))
      const first = new Set<Element>()
      const frame = () => {
        // While the page loads, a visitor who jumps to the end sees each section as it arrives.
        if (window.loading) scrollTo(0, document.documentElement.scrollHeight)
        for (const link of document.body?.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]') ?? []) {
          const section = link.nextElementSibling
          if (!section || first.has(section) || !section.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue
          const box = section.getBoundingClientRect()
          if (box.bottom <= 0 || box.top >= innerHeight || box.height === 0) continue
          first.add(section)
          window.seen.push({
            section: section.id || section.className,
            loaded: loaded.has(link),
            font: getComputedStyle(section)
              .fontFamily.split(',')[0]!
              .trim()
              .replace(/^["']|["']$/g, '')
          })
        }
        requestAnimationFrame(frame)
      }
      requestAnimationFrame(frame)
    })

    const response = await page.goto(path, { waitUntil: 'load' })
    expect(response?.status()).toBe(200)
    // Then every section still shown, top to bottom, one frame on screen each (the journey's dock, shown while the page
    // loads, is hidden once its script has wired it).
    const sections = await page.evaluate(async () => {
      const after = [...document.body.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')]
        .flatMap(link => link.nextElementSibling ?? [])
        .filter(section => section.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
      for (const section of after) {
        section.scrollIntoView()
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      }
      return after.map(section => section.id || section.className)
    })
    const seen = await page.evaluate(() => window.seen)

    // Soft: one run reports every check that fails, since this runs once, by hand.
    expect.soft(errors).toEqual([])
    expect.soft(sections.length).toBeGreaterThan(0)
    expect.soft(seen.map(s => s.section)).toEqual(expect.arrayContaining(sections))
    expect.soft(seen.filter(s => !s.loaded).map(s => `${s.section} was on screen before its stylesheet loaded`)).toEqual([])
    expect.soft(seen.filter(s => !SITE_FONTS.has(s.font)).map(s => `${s.section} is set in ${s.font}`)).toEqual([])
  })
}

test('an unknown path answers with a real 404', async ({ page }) => {
  const response = await page.goto('/no-such-page/')
  expect(response?.status()).toBe(404)
})
