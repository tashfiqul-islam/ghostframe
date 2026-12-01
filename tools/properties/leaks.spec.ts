// The temp-folder guard (tools/ci/leaks.ts, tools/leaks.preload.ts): a `bun test` run that leaves a `gf-*` or
// `ghostframe-bench-*` folder behind fails and names it; one that cleans up, or leaves another name, passes.
import { afterAll, describe, expect, test } from 'bun:test'
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { LEAKED, privateTemp } from '../ci/leaks'
import { removeTemp, tempDir } from '../../statusline/testenv'

afterAll(removeTemp)

const PRELOAD = join(import.meta.dirname, '..', 'leaks.preload.ts')

/** A spec file that makes a temp folder named `prefix`, and removes it only when `isRemoved`. */
const specMaking = (prefix: string, isRemoved: boolean): string =>
  [
    "import { test } from 'bun:test'",
    "import { mkdtempSync, rmSync } from 'node:fs'",
    "import { tmpdir } from 'node:os'",
    "import { join } from 'node:path'",
    '',
    "test('makes a folder', () => {",
    `  const dir = mkdtempSync(join(tmpdir(), '${prefix}'))`,
    isRemoved ? '  rmSync(dir, { recursive: true })' : '',
    '})',
    ''
  ].join('\n')

/** Runs that spec under the preload, as `bun test` runs the repository's own. */
function run(spec: string): { code: number; err: string } {
  const dir = tempDir('gf-leaks-spec-')

  mkdirSync(join(dir, 'fixture'))
  writeFileSync(join(dir, 'fixture', 'made.spec.ts'), spec)
  const r = Bun.spawnSync([process.execPath, 'test', '--preload', PRELOAD, '.'], { cwd: join(dir, 'fixture'), stdout: 'pipe', stderr: 'pipe' })

  return { code: r.exitCode, err: r.stderr.toString() }
}

describe('the names a run must not leave behind', () => {
  test.each(['gf-git-a1B2c3', 'gf-bench-on-x', 'ghostframe-bench-Zz9', 'gf-statusline-spec-q'])('%s is one', name => {
    expect(LEAKED.test(name)).toBe(true)
  })

  test.each(['gf', 'gfx-1', 'claude', 'ghostframe', 'bun-install-x'])('%s is not', name => {
    expect(LEAKED.test(name)).toBe(false)
  })
})

describe('a bun test run', () => {
  test('that leaves a gf-* folder behind fails, and names it', () => {
    const r = run(specMaking('gf-leaky-', false))

    expect(r.code).toBe(1)
    expect(r.err).toMatch(/the run left 1 temp folder behind: gf-leaky-\w+/)
  })

  test('that leaves a ghostframe-bench-* folder behind fails', () => {
    const r = run(specMaking('ghostframe-bench-', false))

    expect(r.code).toBe(1)
    expect(r.err).toMatch(/ghostframe-bench-\w+/)
  })

  test('that removes what it made passes', () => {
    expect(run(specMaking('gf-tidy-', true)).code).toBe(0)
  })

  test('that leaves a folder with another name is not the guard`s to fail', () => {
    expect(run(specMaking('other-', false)).code).toBe(0)
  })
})

test('the guard removes the folder it made for the run when the run ends', () => {
  expect(run(specMaking('gf-tidy-', true)).code).toBe(0)
  // This process's temp folder is the guard's own, so a `gf-run-*` folder in it would be the nested run's.
  expect(readdirSync(tmpdir()).filter(name => name.startsWith('gf-run-'))).toEqual([])
})

test('a child run given its own temp folder (a CI step) leaves its leaks there, named, and the folder is removed', () => {
  const env = { ...process.env }
  const { root, finish } = privateTemp(env)
  const child = "require('node:fs').mkdirSync(require('node:path').join(require('node:os').tmpdir(), 'gf-child-1'))"

  expect(Bun.spawnSync([process.execPath, '-e', child], { env }).exitCode).toBe(0)
  expect(finish()).toEqual(['gf-child-1'])
  expect(existsSync(root)).toBe(false)
})
