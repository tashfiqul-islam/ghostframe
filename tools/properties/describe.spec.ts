// The test-command pattern (hooks/shared/calls/describe.ts, spec 13.1) stays linear on hostile input: a shell command
// is text from outside, and the pattern runs on every one. Run under Bun, whose regex engine backtracks as the hooks'
// runtime does (the plugin test sandbox's does not, so the guard lives here).
import { expect, test } from 'bun:test'

import { TEST_CMD } from '../../hooks/shared/calls/describe'
import { timed } from '../../tests/support/prepush.ts'

const timing = timed(test)

timing('a run of `timeout` options that never reaches a runner fails at once, not after 2^n tries', () => {
  // CodeQL's case: each ` -k -!` could be read as one option with a value or as two options.
  const hostile = `\ntimeout${' -k -!'.repeat(30)} x`
  const start = performance.now()

  expect(TEST_CMD.test(hostile)).toBe(false)
  // Linear, this takes microseconds; the old pattern took over a second at 30 options, 4 times longer for each 2 more.
  expect(performance.now() - start).toBeLessThan(250)
})
