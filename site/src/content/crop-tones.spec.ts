// The crop tones' one source is CROP_TONES (features.ts). The Cockpit features and the release highlights each style
// a crop's runs in their own below-fold stylesheet: a stylesheet imported by both would be one module in one group's
// chunk, linking the cockpit group on /releases/ or putting the tones inline in both first viewports (stack.md, render
// path). So each component writes the rules, and this holds both to the source, rule for rule.
import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { CROP_TONES } from './features'

const RULE = /pre :global\(\.([\w-]+)\) \{\s*([\w-]+): var\((--[\w-]+)\);\s*\}/g

const rules = (file: string) =>
  [...readFileSync(join(import.meta.dir, '..', file), 'utf8').matchAll(RULE)]
    .map(m => [m[1]!, m[2]!, m[3]!] as const)
    .toSorted((a, b) => a[0].localeCompare(b[0]))

const source = Object.entries(CROP_TONES)
  .map(([tone, [property, token]]) => [tone, property, token] as const)
  .toSorted((a, b) => a[0].localeCompare(b[0]))

describe('crop tones', () => {
  for (const file of ['features/Features.astro', 'release-notes/Highlight.astro']) {
    test(`${file} styles every tone as CROP_TONES says, and no other`, () => {
      expect(rules(file)).toEqual(source)
    })
  }
})
