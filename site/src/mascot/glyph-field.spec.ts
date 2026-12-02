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

// Safari before 16.4 (and Playwright's Windows WebKit) has no transferControlToOffscreen: the field then stays as it is
// with no script, its canvas blank, and nothing is thrown or logged.
test('drawField leaves the canvas unpainted, without an error, where a canvas cannot be handed to a worker', async () => {
  const { drawField } = await import('./glyph-field')
  const savedCanvas = g['HTMLCanvasElement']
  g['HTMLCanvasElement'] = { prototype: {} }
  try {
    const canvas = { width: 0, height: 0, dataset: {} as Record<string, string> }
    const field = { cols: 140, rows: 87, ex: 70, ey: 38, chars: [], v: '' }
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a stand-in canvas: Bun has no DOM, and drawField reads none of it here
    expect(await drawField(field, [canvas as unknown as HTMLCanvasElement])).toBeUndefined()
    expect(canvas).toEqual({ width: 0, height: 0, dataset: {} })
  } finally {
    g['HTMLCanvasElement'] = savedCanvas
  }
})
