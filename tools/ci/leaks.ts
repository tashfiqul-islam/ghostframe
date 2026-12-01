// The temp-folder guard (#139). The specs, self-tests and benchmarks make folders named `gf-*` or `ghostframe-bench-*`
// and each removes its own; a run that leaves one behind fails, naming it.
//
// A run gets a temp folder of its own: `privateTemp` points TEMP, TMP and TMPDIR at it, so every `tmpdir()` in the
// process and in the processes it starts lands there. What is left in it when the run ends is what the run leaked, and
// no other run on the machine (two worktrees' gates, a developer's own tests) can be mistaken for it.
//
//   tools/leaks.preload.ts   bun test's preload: the guard for every `bun test` (bunfig.toml names it)
//   tools/ci/ci.ts           the same, around each CI step (self-tests, benchmarks and the plugin's test runner included)
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** The names this repository gives the folders its specs, self-tests and benchmarks make. */
export const LEAKED: RegExp = /^(?:gf-|ghostframe-bench-)/

/**
 * Gives a run a temp folder of its own.
 * @param env the environment the run starts with: `process.env` for this process, or a copy for a child
 * @returns the folder, and `finish`: removes it and returns the names of the folders the run left in it
 */
export function privateTemp(env: Record<string, string | undefined>): { root: string; finish: () => string[] } {
  const root = mkdtempSync(join(tmpdir(), 'gf-run-'))

  for (const name of ['TEMP', 'TMP', 'TMPDIR']) env[name] = root

  return {
    root,
    finish: () => {
      const left = readdirSync(root).filter(name => LEAKED.test(name))

      // maxRetries: on Windows a process that has only just exited can hold a file a moment longer.
      rmSync(root, { recursive: true, force: true, maxRetries: 5 })

      return left
    }
  }
}

/**
 * The failure message for a run that left folders behind.
 * @param left the folders' names
 * @returns the message
 */
export const leakMessage = (left: readonly string[]): string =>
  `the run left ${left.length} temp folder${left.length === 1 ? '' : 's'} behind: ${left.join(', ')}. Whatever made it removes it when it is done, a failed test included (afterAll or finally; \`tempDir\` in statusline/testenv.ts for a status line spec).`
