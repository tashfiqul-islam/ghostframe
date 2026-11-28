import { expect, test } from 'claude-code/testing'

import { ONE_CELL_RANGES, graphemesOf, segmentedWidth, stripAnsi, takesFastPath, widthOf } from '../../../hooks/shared/look/width'

test('plain text and the empty string take one cell per character', () => {
  expect(widthOf('')).toBe(0)
  expect(widthOf('abc')).toBe(3)
})

test('text-presentation symbols take one cell; VS16 makes them two-cell emoji', () => {
  expect(widthOf('\u00A9')).toBe(1)
  expect(widthOf('\u2122')).toBe(1)
  expect(widthOf('\u00A9\uFE0F')).toBe(2)
  expect(widthOf('\u263A\uFE0E')).toBe(1)
  expect(widthOf('\u263A\uFE0F')).toBe(2)
})

test('emoji clusters take two cells: flags, keycaps, ZWJ sequences, default emoji, skin tones', () => {
  expect(widthOf('\u{1F1FA}\u{1F1F8}')).toBe(2)
  expect(widthOf('1\uFE0F\u20E3')).toBe(2)
  expect(widthOf('#\uFE0F\u20E3')).toBe(2)
  expect(widthOf('\u{1F468}\u200D\u{1F469}\u200D\u{1F467}')).toBe(2)
  expect(widthOf('\u{1F60A}')).toBe(2)
  expect(widthOf('\u{1F44D}\u{1F3FD}')).toBe(2)
})

test('East Asian wide and fullwidth characters take two cells each', () => {
  expect(widthOf('\u4E2D\u6587')).toBe(4)
  expect(widthOf('\uFF21\uFF22')).toBe(4)
})

test('zero-width characters and combining marks take no cells', () => {
  expect(widthOf('a\u200Bb')).toBe(2)
  expect(widthOf('\u200D')).toBe(0)
  expect(widthOf('e\u0301')).toBe(1)
})

test('ANSI escapes take no cells and stripAnsi removes them', () => {
  expect(widthOf('\x1b[31mred\x1b[0m')).toBe(3)
  expect(stripAnsi('\x1b[31mred\x1b[0m')).toBe('red')
  expect(stripAnsi('\x1b]8;;https://example.com\x07link\x1b]8;;\x1b\\')).toBe('link')
})

test('an escape with an intermediate byte takes no cells either: the charset reset `tput sgr0` prints', () => {
  expect(stripAnsi('\x1b(B\x1b[mdone')).toBe('done')
  expect(widthOf('\x1b(Bdone')).toBe(4)
  expect(stripAnsi('\x1b=\x1bcok')).toBe('ok')
})

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
const clustersOf = (s: string): string[] => Array.from(segmenter.segment(s), g => g.segment)

test('the fast path is exact: every code point it takes is one cell and one cluster, alone and beside a letter', () => {
  const wrong: string[] = []

  for (const [lo, hi] of ONE_CELL_RANGES) {
    for (let cp = lo; cp <= hi; cp++) {
      const ch = String.fromCodePoint(cp)

      for (const s of [ch, `a${ch}`, `${ch}a`]) {
        // The fast path answers s.length cells and s.split('') clusters without segmenting.
        if (widthOf(s) !== s.length || segmentedWidth(s) !== s.length) wrong.push(`width ${cp.toString(16)} in ${JSON.stringify(s)}`)
        if (JSON.stringify(graphemesOf(s)) !== JSON.stringify(clustersOf(s))) wrong.push(`clusters ${cp.toString(16)} in ${JSON.stringify(s)}`)
      }
    }
  }
  expect(wrong).toEqual([])
})

test('the fast path never takes a zero-width or joining code point', () => {
  const joining = [0xad, 0x200b, 0x200c, 0x200d, 0x200e, 0x200f, 0x2028, 0x2029, 0x2060, 0x0300, 0x036f, 0xfe0e, 0xfe0f, 0x1b]
  const taken = joining.filter(cp => ONE_CELL_RANGES.some(([lo, hi]) => cp >= lo && cp <= hi))

  expect(taken).toEqual([])
  expect(widthOf('e\u0301')).toBe(1)
  expect(widthOf('a\u00ad')).toBe(1)
  expect(graphemesOf('e\u0301x')).toEqual(['e\u0301', 'x'])
})

// The fast path agrees with the full measure on every code point it takes ("the fast path is exact" above). A code point
// it does not take goes to the full measure itself, so what must hold is that it takes nothing outside its ranges.
// Comparing both measures on all 127k BMP strings segmented each one four times: 1 to 4 s on CI, past the 5 s limit
// under load, and the same work again when split into 16 blocks.
test('the fast path takes nothing outside its ranges: every BMP code point, every 61st above', () => {
  const inRanges = (cp: number) => ONE_CELL_RANGES.some(([lo, hi]) => cp >= lo && cp <= hi)
  const wrong: string[] = []

  for (let cp = 0; cp <= 0x10ffff; cp += cp < 0x10000 ? 1 : 61) {
    if (cp >= 0xd800 && cp <= 0xdfff) continue
    const ch = String.fromCodePoint(cp)

    if (takesFastPath(ch) !== inRanges(cp) || takesFastPath(`a${ch}`) !== inRanges(cp)) wrong.push(cp.toString(16))
  }
  expect(wrong).toEqual([])
})

test('a string the fast path does not take is measured in full, as the segmenter sees it (every 61st BMP code point)', () => {
  const wrong: string[] = []

  for (let cp = 0; cp <= 0xffff; cp += 61) {
    if (cp >= 0xd800 && cp <= 0xdfff) continue
    const ch = String.fromCodePoint(cp)

    for (const s of [ch, `a${ch}`]) {
      if (takesFastPath(s)) continue
      if (widthOf(s) !== segmentedWidth(s)) wrong.push(`width ${cp.toString(16)}`)
      if (JSON.stringify(graphemesOf(s)) !== JSON.stringify(clustersOf(s))) wrong.push(`clusters ${cp.toString(16)}`)
    }
  }
  expect(wrong).toEqual([])
})
