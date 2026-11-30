// A spec that asserts a time limit is written with `timed(test)` (tests/support/prepush.ts). The pre-push hook sets
// GHOSTFRAME_PREPUSH=1 and such a spec registers nothing; without it, the spec registers and runs, as in CI.
import { expect, test } from 'bun:test'
import { join } from 'node:path'

const MODULE = join(import.meta.dir, '..', '..', 'tests', 'support', 'prepush.ts')

/** How many times a `timed(test)` spec's body ran, in a process whose pre-push flag is `flag`. */
const registered = (flag: string | undefined): number => {
  const env = { ...process.env }

  if (flag === undefined) delete env['GHOSTFRAME_PREPUSH']
  else env['GHOSTFRAME_PREPUSH'] = flag
  const code = `import { timed } from ${JSON.stringify(MODULE)}; let n = 0; timed((_name: string, body: () => void) => { body() })('x', () => { n++ }); console.log(n)`
  const run = Bun.spawnSync(['bun', '-e', code], { env, stderr: 'pipe' })

  if (run.exitCode !== 0) throw new Error(run.stderr.toString())

  return Number(run.stdout.toString().trim())
}

test('with GHOSTFRAME_PREPUSH=1, the body of a timing spec does not run', () => {
  expect(registered('1')).toBe(0)
})

test('without the flag, or with any other value, the body of a timing spec runs', () => {
  expect(registered(undefined)).toBe(1)
  expect(registered('0')).toBe(1)
  expect(registered('')).toBe(1)
})
