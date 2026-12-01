import { expect, test } from '@playwright/test'
import { join } from 'node:path'
import { builtPages } from '#build/page-text/pages'

const pages = builtPages(join(import.meta.dirname, '..', '..', 'dist'))

// Before the first frame nothing is laid out, so a script reading a box makes the browser lay out the whole page inside
// that script. Lighthouse's mobile run then counts the layout as the script's own long task, after first paint: on
// /releases/ the nav's frame measuring its link and on /404.html the search frame were 70 and 40 ms of blocking time.
// After the first frame (first-frame.ts) the layout is done and a read costs nothing. The init script records every
// layout read a script makes before the head script marks the first frame, with the line that made it. A style read
// counts too: the footer is a size container (container-type: inline-size), so a style update waits on its layout, and the
// hero's getComputedStyle(...).getPropertyValue('--bp-narrow') was 35 ms of layout inside its script (CI run
// 46615956230, mobile TBT 92 on /).
const recordEarlyReads = () => {
  const reads: string[] = []
  Object.assign(window, { earlyLayoutReads: reads })
  const note = (name: string) => {
    if ('painted' in document.documentElement.dataset) return
    // Only the page's own scripts: Playwright's injected script (an anonymous one) reads boxes to check the locator.
    const line = new Error().stack?.split('\n').find(l => l.includes('http://'))
    if (line) reads.push(`${name} at ${line.trim()}`)
  }
  const getters: [object, string[]][] = [
    [HTMLElement.prototype, ['offsetWidth', 'offsetHeight', 'offsetLeft', 'offsetTop']],
    [Element.prototype, ['clientWidth', 'clientHeight', 'scrollWidth', 'scrollHeight']]
  ]
  for (const [proto, names] of getters) {
    for (const name of names) {
      const own = Object.getOwnPropertyDescriptor(proto, name)
      if (!own?.get) throw new Error(`no ${name} getter to watch`)
      Object.defineProperty(proto, name, {
        ...own,
        get() {
          note(name)
          return own.get?.call(this)
        }
      })
    }
  }
  const getPropertyValue: unknown = Object.getOwnPropertyDescriptor(CSSStyleDeclaration.prototype, 'getPropertyValue')?.value
  if (typeof getPropertyValue !== 'function') throw new Error('no getPropertyValue method to watch')
  CSSStyleDeclaration.prototype.getPropertyValue = function (this: CSSStyleDeclaration, name: string): string {
    note('getPropertyValue')
    return String(Reflect.apply(getPropertyValue, this, [name]))
  }
  for (const name of ['getBoundingClientRect', 'getClientRects'] as const) {
    const method = Element.prototype[name] as (this: Element) => unknown
    Object.defineProperty(Element.prototype, name, {
      value(this: Element) {
        note(name)
        return method.call(this)
      }
    })
  }
}

for (const width of [1440, 390]) {
  test.describe(`at ${width}`, () => {
    test.use({ viewport: { width, height: 900 } })

    for (const path of pages) {
      test(`${path} reads no layout before its first frame`, async ({ page }) => {
        await page.addInitScript(recordEarlyReads)
        await page.goto(path)
        await expect(page.locator('html[data-painted]')).toBeAttached()
        expect(await page.evaluate(() => Reflect.get(window, 'earlyLayoutReads'))).toEqual([])
      })
    }
  })
}
