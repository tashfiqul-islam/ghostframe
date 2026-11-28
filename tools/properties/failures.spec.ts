// Properties of failure keys (hooks/cockpit/steps/failures.ts, spec 13.1): a command's key does not depend on how it
// was wrapped, prefixed or redirected, a key reads back from its text, and a later success with the same key, or a
// broader one, fixes the failure.
import { describe, test } from 'bun:test'
import * as fc from 'fast-check'

import { failureKey, fixes, keyOf, keyText, type FailureKey } from '../../hooks/cockpit/steps/failures'

// A command: a program, an optional subcommand and arguments, plain words a shell passes through unchanged.
const plain = fc.stringMatching(/^[a-z][a-z0-9_]{0,9}$/)
const arg = fc.oneof(plain, fc.stringMatching(/^[a-z]{1,8}\/[a-z]{1,8}\.(?:ts|md|json)$/), fc.stringMatching(/^--?[a-z]{1,8}$/))
const command = fc
  .tuple(fc.constantFrom('bun', 'git', 'npm', 'cargo', 'ls', 'grep', 'python', 'make'), fc.array(arg, { maxLength: 5 }))
  .map(([program, args]) => [program, ...args].join(' '))
const wrapper = fc.constantFrom('time', 'nohup', 'nice -n 10', 'timeout 600', 'timeout -k 5 600', 'env A=1 B=2', 'nohup timeout 900')
const key = (cmd: string): FailureKey => failureKey('shell', cmd, '')

describe('failure keys', () => {
  test('a key built from a wrapped command equals the unwrapped one', () => {
    fc.assert(fc.property(wrapper, command, (w, cmd) => JSON.stringify(key(`${w} ${cmd}`)) === JSON.stringify(key(cmd))))
  })

  test("a `cd` prefix does not change a command's key", () => {
    fc.assert(
      fc.property(
        fc.stringMatching(/^[a-z]{1,8}(?:\/[a-z]{1,8}){0,2}$/),
        command,
        (dir, cmd) => JSON.stringify(key(`cd ${dir} && ${cmd}`)) === JSON.stringify(key(cmd))
      )
    )
  })

  test("a redirection does not change a command's key", () => {
    const redirect = fc.constantFrom('2>&1', '> out.log', '>> out.log', '2> err.txt')

    fc.assert(fc.property(command, redirect, (cmd, r) => JSON.stringify(key(`${cmd} ${r}`)) === JSON.stringify(key(cmd))))
  })

  test('only the first command of a chain is keyed', () => {
    fc.assert(
      fc.property(command, command, fc.constantFrom('&&', '||', ';', '|'), (a, b, op) => JSON.stringify(key(`${a} ${op} ${b}`)) === JSON.stringify(key(a)))
    )
  })

  test('a key reads back from its text', () => {
    const part = fc.stringMatching(/^[a-z0-9./_-]{0,12}$/)
    const k = fc.record({ program: fc.stringMatching(/^[a-z][a-z0-9_-]{0,9}$/), sub: part, target: part })

    fc.assert(fc.property(k, x => JSON.stringify(keyOf(keyText(x))) === JSON.stringify(x)))
  })

  test('a success fixes a failure with its own key, and a broader key fixes it too', () => {
    fc.assert(
      fc.property(command, cmd => {
        const k = key(cmd)

        return fixes(k, k) && fixes({ ...k, target: '' }, k)
      })
    )
  })

  test('a success of another program never fixes a failure', () => {
    fc.assert(fc.property(command, command, (a, b) => key(a).program === key(b).program || !fixes(key(b), key(a))))
  })

  test('never throws, whatever the command', () => {
    fc.assert(
      fc.property(
        fc.string(),
        fc.constantFrom('shell', 'test', 'edit'),
        fc.constantFrom<'bash' | 'pwsh'>('bash', 'pwsh'),
        (cmd, kind, shell) => typeof failureKey(kind, cmd, cmd, undefined, shell).program === 'string'
      )
    )
  })
})
