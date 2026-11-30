import { expect, test } from '@playwright/test'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'

import { words } from '../content/words'

const { items } = words.features
const site = join(import.meta.dirname, '..', '..')
const longOf = (w: string | { text: string }) => (typeof w === 'string' ? w : w.text)

// Page-1440-a and Page-390-a: a line of each feature's crop, as the boards print it.
const cropLines = [
  'CI was on Bun 1.4.1. The tests and the code were right; the runner was old.',
  '3 files changed',
  '→ Next: set LANG=C.UTF-8 in ci.yml, or skip these two on Windows.',
  '◆  TURN 7 · AFTER REWIND',
  '▸ shell  bun test hooks/width   running'
]

test.describe('the Cockpit features', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('the feature crops are story: one untranslated pre each, inside [data-demo], one span per run', async ({ page }) => {
    await page.goto('/')
    const crops = page.locator('#cockpit pre')
    await expect(crops).toHaveCount(items.length)
    await Promise.all(cropLines.map((line, i) => expect(crops.nth(i)).toContainText(line)))
    const shapes = await crops.evaluateAll(list =>
      list.map(pre => ({
        translate: pre.getAttribute('translate'),
        inDemo: pre.closest('[data-demo]') !== null,
        // No element per cell: the pre holds runs, each a span of text alone.
        runs: [...pre.children].every(run => run.tagName === 'SPAN' && run.children.length === 0),
        fewerRunsThanCells: pre.children.length * 4 < (pre.textContent ?? '').length
      }))
    )
    expect(shapes).toEqual(cropLines.map(() => ({ translate: 'no', inDemo: true, runs: true, fewerRunsThanCells: true })))
  })

  test('the built site gives the checks no finding: the story names runtimes and versions only in [data-demo]', () => {
    // `mise run checks`, in Bun: the checks read pages with Bun's HTML parser, which Node does not have.
    const run = spawnSync('bun', ['build/checks/run.ts'], { cwd: site, encoding: 'utf8' })
    expect([run.status, run.stderr.trim(), run.stdout.trim()]).toEqual([0, '', 'site checks: no findings'])
  })

  test("each feature names its parts beside the crop's lettered callouts", async ({ page }) => {
    await page.goto('/')
    const rows = page.locator('#cockpit [data-feature]')
    await expect(rows).toHaveCount(items.length)
    await Promise.all(
      items.flatMap((item, i) => {
        const row = rows.nth(i)
        const letters = item.keys.map((_, k) => String.fromCharCode(65 + k))
        return [
          expect(row.getByRole('heading', { level: 3 })).toHaveText(item.name),
          expect(row.locator('[data-keys] li')).toHaveText(
            item.keys.map((key, k) => `${letters[k]!} ${longOf(key)}`),
            { useInnerText: true }
          ),
          expect(row.locator('[data-callout]')).toHaveText(letters)
        ]
      })
    )
  })
})

test('at 390 the feature keys read their short words, and only those', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  const section = page.locator('#cockpit')
  const shortened = items.flatMap(item => item.keys).filter(key => typeof key !== 'string')
  expect(shortened.length).toBeGreaterThan(0)
  await Promise.all(
    shortened.flatMap(key => [
      expect(section.getByText(key.short, { exact: true })).toBeVisible(),
      expect(section.getByText(key.text, { exact: true })).toBeHidden()
    ])
  )
})
