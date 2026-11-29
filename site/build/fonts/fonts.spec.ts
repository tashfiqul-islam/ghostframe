import { describe, expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { FONT_FILES, GLYPHS, GLYPH_FACE_POINTS, WORDS_POINTS } from './glyphs'
import { INSTANCER_AXES, inputsHash } from './inputs'

const dir = join(import.meta.dirname, '..', '..', 'public', 'fonts')
const coverage: Record<string, { sha256: string; codePoints: number[] }> = JSON.parse(readFileSync(join(dir, 'coverage.json'), 'utf8'))
const held = (file: string) => new Set(coverage[file]!.codePoints)

describe('the font subsets', () => {
  test.each(Object.values(FONT_FILES))('%s matches its entry in coverage.json', file => {
    const sha256 = createHash('sha256')
      .update(readFileSync(join(dir, file)))
      .digest('hex')
    expect(coverage[file]?.sha256).toBe(sha256)
  })

  // The committed licences are LF; the fonts task must write them so, on Windows too, or a rerun shows a diff.
  test.each(['OFL-hanken-grotesk.txt', 'OFL-jetbrains-mono.txt', 'OFL-julia-mono.txt'])('%s has LF line endings, no CR', file => {
    expect(readFileSync(join(dir, file), 'utf8')).not.toContain('\r')
  })

  test('coverage.json lists the three files and no other', () => {
    expect(Object.keys(coverage).toSorted()).toEqual(Object.values(FONT_FILES).toSorted())
  })

  test('the glyph face holds exactly U+2713, U+21BB, U+2234 and U+25AE', () => {
    expect(coverage[FONT_FILES.glyphs]!.codePoints.toSorted((a, b) => a - b)).toEqual(GLYPH_FACE_POINTS.toSorted((a, b) => a - b))
  })

  test('JetBrains Mono holds box drawing, block elements and the prompt chevron', () => {
    const mono = held(FONT_FILES['JetBrains Mono'])
    for (const point of [0x2500, 0x2580, 0x276f]) expect(mono.has(point)).toBe(true)
  })

  // The demo's turn header draws ◆ (U+25C6) in the terminal's face.
  test('the glyph list holds ◆', () => {
    expect(GLYPHS).toContain(0x25c6)
    expect(held(FONT_FILES['JetBrains Mono']).has(0x25c6)).toBe(true)
  })

  // ADR 0032: the terminal's bold draws in 700, so the mono subset keeps the weight axis up to 700, and its face says so.
  test('the mono subset carries weight 700', () => {
    expect(INSTANCER_AXES.jetbrains).toBe('wght=400:700')
    const css = readFileSync(join(import.meta.dirname, '..', '..', 'src', 'styles', 'fonts.css'), 'utf8')
    expect(css).toMatch(/font-family: 'JetBrains Mono';\s+src: [^;]+;\s+font-weight: 400 700;/)
  })

  // ADR 0017: U+2713 and the glyph face's other three are in neither main font, so the glyph face sets them
  // (the copy button's COPIED ✓); every other character of words.ts is Hanken Grotesk's.
  test('Hanken Grotesk holds every character of words.ts, and the glyph face the four neither main font has', () => {
    const sans = held(FONT_FILES['Hanken Grotesk'])
    const glyphs = held(FONT_FILES.glyphs)
    expect(WORDS_POINTS.filter(point => !sans.has(point) && !(GLYPH_FACE_POINTS.includes(point) && glyphs.has(point)))).toEqual([])
  })
})

// The subset script's inputs (the pinned upstream files, the glyph lists) hash to the value recorded beside the fonts; a
// change to any of them without `mise -C site run fonts` fails here, with no Python.
describe('the font inputs', () => {
  test('inputs.json records the hash of the subset script inputs', () => {
    const recorded: { sha256: string } = JSON.parse(readFileSync(join(dir, 'inputs.json'), 'utf8'))
    expect(recorded.sha256).toBe(inputsHash())
  })
})
