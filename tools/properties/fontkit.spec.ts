// What tools/scripts/readme-art.ts needs from fontkit: a variable font's advances in whole font units. fontkit 3 rounds
// HVAR deltas the way HarfBuzz and browsers do; fontkit 2 left fractions (25541.67 for a line at wght 300), so the
// README art drew its text a few hundredths of a pixel off what a browser shows. The art is drawn from installed fonts,
// which CI does not have, so this opens the Hanken Grotesk subset the site serves.
import { describe, expect, test } from 'bun:test'
import { join } from 'node:path'
import { openSync } from 'fontkit'

const HANKEN = join(import.meta.dir, '..', '..', 'site', 'public', 'fonts', 'hanken-grotesk.woff2')

describe('fontkit, as the README art uses it', () => {
  const font = openSync(HANKEN)

  if (!('getVariation' in font)) throw new Error('hanken-grotesk.woff2 is a font collection, not one font')
  const advances = (wght: number): number[] => {
    const instance = font.getVariation({ wght })

    return Array.from({ length: font.numGlyphs }, (_, id) => instance.getGlyph(id).advanceWidth)
  }

  test('a variable instance has whole-unit advances at every weight the art draws', () => {
    for (const wght of [300, 400, 500, 600, 700, 800]) {
      expect(advances(wght).filter(a => !Number.isInteger(a))).toEqual([])
    }
  })

  test('the advances at a weight are the ones HarfBuzz rounds to', () => {
    expect(advances(500).slice(0, 12)).toEqual([508, 649, 605, 706, 679, 582, 562, 733, 683, 252, 553, 644])
  })
})
