// Properties of the code that cleans text from outside before it is drawn: a shell's output (hooks/shared/calls/tests.ts),
// terminal escapes (hooks/shared/look/width.ts), and the JSON Claude Code hands the status line (statusline/facts.ts).
import { describe, test } from 'bun:test'
import * as fc from 'fast-check'

import { clean, showControls } from '../../hooks/shared/calls/tests'
import { stripAnsi, widthOf } from '../../hooks/shared/look/width'
import { factsOf } from '../../statusline/facts'

// Text as a shell prints it: words, control characters and escape sequences mixed.
const escape = fc.oneof(
  // oxlint-disable-next-line eslint/no-control-regex -- escape sequences are the input under test
  fc.stringMatching(/^\x1b\[[0-9;]{0,8}[A-Za-z]$/),
  // oxlint-disable-next-line eslint/no-control-regex -- escape sequences are the input under test
  fc.stringMatching(/^\x1b\][0-9];[a-z ]{0,10}\x07$/),
  fc.constantFrom('\x1b(B', '\x1b=', '\x1bc')
)
const control = fc
  .integer({ min: 0, max: 0x9f })
  .filter(c => c < 0x20 || c >= 0x7f)
  .map(c => String.fromCharCode(c))
const output = fc.array(fc.oneof(fc.string(), escape, control), { maxLength: 20 }).map(parts => parts.join(''))
// A control character a row must never hold: C0 but newline and tab, DEL and C1.
// oxlint-disable-next-line eslint/no-control-regex -- control characters are what the property rules out
const CONTROL = /[\x00-\x08\x0b-\x1f\x7f-\x9f]/

describe("a shell's output, cleaned", () => {
  test('holds no control character or escape, only newlines and tabs', () => {
    fc.assert(fc.property(output, s => !CONTROL.test(clean(s))))
  })

  test('keeps plain text as it was', () => {
    fc.assert(
      fc.property(
        fc.stringMatching(/^[ -~\n\t]*$/).filter(s => !/Shell cwd was reset/.test(s)),
        s => clean(s) === s
      )
    )
  })

  test('cleaning twice is cleaning once', () => {
    fc.assert(fc.property(output, s => clean(clean(s)) === clean(s)))
  })
})

describe('a control character, shown', () => {
  test('leaves no control character, whatever the text', () => {
    fc.assert(fc.property(output, s => !CONTROL.test(showControls(s))))
  })

  test('keeps text with no control as it was, and takes one cell for each control it replaces', () => {
    fc.assert(fc.property(fc.stringMatching(/^[ -~\n\t]*$/), s => showControls(s) === s))
    fc.assert(fc.property(control, c => !CONTROL.test(c) || widthOf(showControls(c)) === (c < '\x20' || c === '\x7f' ? 1 : 4)))
  })
})

describe('terminal escapes, stripped', () => {
  test('leave no escape sequence behind', () => {
    fc.assert(fc.property(fc.array(fc.oneof(fc.stringMatching(/^[ -~]*$/), escape), { maxLength: 12 }), parts => !stripAnsi(parts.join('')).includes('\x1b')))
  })

  test('take up no cells', () => {
    fc.assert(fc.property(fc.stringMatching(/^[ -~]*$/), escape, (s, e) => widthOf(`${e}${s}${e}`) === widthOf(s)))
  })
})

describe("the status line's input from Claude Code", () => {
  test('never throws, and every percentage it reads is between 0 and 100, whatever the JSON', () => {
    fc.assert(
      fc.property(fc.jsonValue({ maxDepth: 4 }), json => {
        const f = factsOf(json, null, {}, 1_000_000)
        const pcts = [f.ctx.pct, f.five.pct, f.week.pct]

        return pcts.every(p => p === null || (p >= 0 && p <= 100))
      })
    )
  })
})
