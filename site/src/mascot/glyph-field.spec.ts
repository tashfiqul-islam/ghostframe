// The face the glyph field waits for: only the first family of --mono, never the local fallback faces.
import { afterAll, beforeAll, expect, test } from 'bun:test'

const tokens: Record<string, string> = {
  '--weight-mono-medium': '500',
  '--type-field': '13.333px',
  '--mono': "'JetBrains Mono', 'Julia Glyphs', 'Mono Fallback', ui-monospace, monospace"
}
const g = globalThis as Record<string, unknown>
const saved = { document: g['document'], getComputedStyle: g['getComputedStyle'] }

beforeAll(() => {
  g['document'] = { documentElement: {} }
  g['getComputedStyle'] = () => ({ getPropertyValue: (name: string) => tokens[name] ?? '' })
})
afterAll(() => {
  g['document'] = saved.document
  g['getComputedStyle'] = saved.getComputedStyle
})

test('loadFace names only the first family of --mono, at the field weight and size', async () => {
  const { loadFace } = await import('./glyph-field')
  expect(loadFace()).toBe("500 13.333px 'JetBrains Mono'")
})
