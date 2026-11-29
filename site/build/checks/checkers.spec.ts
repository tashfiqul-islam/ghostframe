// The type checkers prove they still check: each planted file holds one type error, and each checker must fail on it.
// A checker that silently stops checking (an option ignored, an extension skipped) fails this test instead of
// letting real errors through. ADR 0023.
import { describe, expect, test } from 'bun:test'
import { join } from 'node:path'
import { check as checkIn, type checkers } from './checker'

const planted = join(import.meta.dir, 'fixtures', 'planted')
const check = (checker: keyof typeof checkers, file: string) => checkIn(checker, planted, file)

describe.each(['tsc', 'tsrs'] as const)('%s', checker => {
  test('passes a clean file', () => {
    expect(check(checker, 'clean.ts')).toEqual({ code: 0, out: '' })
  })

  test.each(['bad.ts', 'island.tsx'])('fails on the type error planted in %s', file => {
    const { code, out } = check(checker, file)
    expect(code).not.toBe(0)
    expect(out).toContain('TS2322')
  })
})

describe('tsrs, the checker for .astro files', () => {
  test.each(['frontmatter.astro', 'script.astro'])('fails on the type error planted in %s', file => {
    const { code, out } = check('tsrs', file)
    expect(code).not.toBe(0)
    expect(out).toContain(file)
    expect(out).toContain('TS2322')
  })
})
