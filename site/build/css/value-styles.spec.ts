import { describe, expect, test } from 'bun:test'
import { mergeValueStyles } from './value-styles'

const style = (body: string) => `<style>${body}</style>`
const page = (head: string, body: string) => `<html><head>${head}</head><body>${body}</body></html>`

describe('mergeValueStyles', () => {
  test('rejects a long near-miss block at once (CodeQL js/redos: ":root{" then many "---:")', () => {
    const html = page(style(`:root{${'---:'.repeat(40)}!`), '')
    const start = performance.now()
    expect(mergeValueStyles(html)).toBe(html)
    expect(performance.now() - start).toBeLessThan(50)
  })

  test('still reads several declarations in one rule, with or without a last ";"', () => {
    const html = page(`${style(':root{--a:1;--b:2}')}${style("[data-v='1']{--v:1;--w:-2;}")}`, '')
    expect(mergeValueStyles(html)).toBe(page(style(":root{--a:1;--b:2}[data-v='1']{--v:1;--w:-2;}"), ''))
  })

  test("moves every value block into one style at the head's end, each rule once, in page order", () => {
    const html = page(
      style('.a[data-astro-cid-x]{color:red}'),
      `${style("[data-v='41']{--v:41}")}<i data-v="41"></i>${style("[data-v='8']{--v:8}[data-pace='22']{--pace:22}")}` +
        `${style("[data-v='41']{--v:41}")}${style(':root{--hex-lattice:url("data:image/svg+xml,%3Csvg%3E")}')}<footer></footer>`
    )
    expect(mergeValueStyles(html)).toBe(
      page(
        style('.a[data-astro-cid-x]{color:red}') +
          style(`[data-v='41']{--v:41}[data-v='8']{--v:8}[data-pace='22']{--pace:22}:root{--hex-lattice:url("data:image/svg+xml,%3Csvg%3E")}`),
        '<i data-v="41"></i><footer></footer>'
      )
    )
  })

  test('leaves a page with no value block as it is, and never touches a style with other rules', () => {
    const html = page(style('.a{color:red}'), style('[data-x]{--x:1}.b{color:blue}'))
    expect(mergeValueStyles(html)).toBe(html)
  })
})
