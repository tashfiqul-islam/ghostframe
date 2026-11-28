// Properties of the secret detector (hooks/transcript/rows/secret.ts): a paste that holds a key never shows as a
// preview, and an ordinary log line is never hidden. Property-based with fast-check, which OpenSSF Scorecard's Fuzzing
// check counts for TypeScript (docs/development/testing.md, "Property tests").
import { describe, expect, test } from 'bun:test'
import * as fc from 'fast-check'

import { looksSecret } from '../../hooks/transcript/rows/secret'

// Words a log line is made of: lower-case words, numbers, levels and punctuation, none of them secret-sounding and
// none long enough to read as a random token.
const word = fc.oneof(
  fc.constantFrom('build', 'started', 'done', 'error', 'warning', 'file', 'line', 'ok', 'failed', 'passed', 'tests', 'in', 'at', 'ms', 'took'),
  fc.stringMatching(/^[a-z]{1,12}$/).filter(w => !/key|token|secret|pass|cred|pwd/.test(w)),
  fc.integer({ min: 0, max: 999_999 }).map(String),
  fc.constantFrom('INFO', 'WARN', 'DEBUG', 'ERROR', '[1/3]', '(2.4s)', '-', ':', '→', '✓', '✗')
)
const logLine = fc.array(word, { minLength: 1, maxLength: 24 }).map(ws => ws.join(' '))
const keyBody = (min: number, max: number) => fc.stringMatching(new RegExp(`^[A-Za-z0-9]{${min},${max}}$`))
const known = fc.oneof(
  keyBody(16, 40).map(b => `sk-ant-${b}`),
  keyBody(20, 40).map(b => `ghp_${b}`),
  keyBody(20, 40).map(b => `glpat-${b}`),
  fc.stringMatching(/^[A-Z0-9]{16}$/).map(b => `AKIA${b}`)
)

describe('the secret detector', () => {
  test('never hides an ordinary log line', () => {
    fc.assert(fc.property(logLine, line => !looksSecret(line)))
  })

  test('never hides hex: commit SHAs, checksums and UUIDs', () => {
    const hex = fc.stringMatching(/^[0-9a-f]{7,64}$/)

    fc.assert(fc.property(fc.array(hex, { minLength: 1, maxLength: 6 }), xs => !looksSecret(xs.join(' '))))
  })

  test('always catches a known key shape, wherever it sits in the paste', () => {
    fc.assert(fc.property(logLine, known, logLine, (before, key, after) => looksSecret(`${before} ${key} ${after}`)))
  })

  test('always catches a PEM block', () => {
    const label = fc.constantFrom('RSA PRIVATE KEY', 'PRIVATE KEY', 'OPENSSH PRIVATE KEY', 'CERTIFICATE')

    fc.assert(fc.property(logLine, label, (before, l) => looksSecret(`${before}\n-----BEGIN ${l}-----\nMIIB\n-----END ${l}-----`)))
  })

  test('a paste that holds a secret still does with more lines after it', () => {
    fc.assert(fc.property(fc.string(), fc.string(), (a, b) => !looksSecret(a) || looksSecret(`${a}\n${b}`)))
  })

  test('never throws, whatever the paste', () => {
    fc.assert(fc.property(fc.string({ unit: 'binary' }), s => typeof looksSecret(s) === 'boolean'))
  })
})

test('the detector catches the shapes the spec names (a fixed example beside the properties)', () => {
  expect(looksSecret('export ANTHROPIC_API_KEY=sk-ant-api03-abcdefghijklmnop')).toBe(true)
  expect(looksSecret('build done in 2.4s')).toBe(false)
})
