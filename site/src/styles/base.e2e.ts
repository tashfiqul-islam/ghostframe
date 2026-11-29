import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'

import { readTokens } from '#build/tokens/tokens'

const tokens = readTokens(readFileSync(join(import.meta.dirname, 'tokens.css'), 'utf8'))

/** A token's #rrggbb value as the browser computes it, `rgb(r, g, b)`. */
function rgb(name: string): string {
  const hex = tokens.get(name)
  if (!hex || !/^#[0-9a-f]{6}$/.test(hex)) throw new Error(`tokens.css has no #rrggbb ${name}`)
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
  return `rgb(${String(r)}, ${String(g)}, ${String(b)})`
}

// Owner, 2026-11-30: selected text takes a neutral colour from the tokens, not the boards' gold.
test('selected text is neutral', async ({ page }) => {
  await page.goto('/')
  const selection = await page
    .locator('main p')
    .first()
    .evaluate(p => {
      const style = getComputedStyle(p, '::selection')
      return { background: style.backgroundColor, color: style.color }
    })
  expect(selection).toEqual({ background: rgb('--line-3'), color: rgb('--text') })
  expect(selection.background).not.toBe(rgb('--gold'))
})
