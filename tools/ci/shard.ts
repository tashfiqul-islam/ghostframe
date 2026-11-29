// The plugin's tests in shards (docs/development/ci.md): `claude plugin test` runs every test file at once, each in a
// child, and a shared runner's few cores make each child slower than it is alone. A job given TEST_SHARD=k/n runs
// only its share, from a copy of the plugin with only those test files, so each child has more of the machine.
// Shares are balanced by each file's time alone (tools/ci/test-times.json): the longest file goes to the share with
// the least time so far.
//
//   bun tools/ci/shard.ts run               the plugin's tests: all of them, or TEST_SHARD's share
//   bun tools/ci/shard.ts plan <k/n>        the files of share k of n, and each share's total time
//   bun tools/ci/shard.ts measure           runs each test file alone and writes tools/ci/test-times.json
//   bun tools/ci/shard.ts --check           every test file has a time, and every share is a part of a partition
//   bun tools/ci/shard.ts --self-test
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

const ROOT = join(import.meta.dirname, '..', '..')
const TIMES = join('tools', 'ci', 'test-times.json')

/** What `claude plugin test` needs besides the test files: the plugin, the engine's types, and what tests import. */
const PLUGIN = [/^hooks\//, /^types\//, /^\.claude-plugin\//, /^statusline\//, /^tools\/perf\//, /^tsconfig(\.base)?\.json$/, /^tests\//]
const isTest = (path: string): boolean => /^tests\/.*\.test\.tsx?$/.test(path)

/** The tracked files, with forward slashes. */
function tracked(root: string): string[] {
  const r = spawnSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' })

  if (r.status !== 0) throw new Error(`git ls-files failed: ${r.stderr}`)

  return r.stdout.split('\0').filter(f => f !== '')
}

/**
 * Each share's files: the longest file first, each into the share with the least time so far (ties: the lower share).
 * @param times each test file's time alone, in ms
 * @param n the number of shares
 * @returns n lists of files, and each list's total time
 */
export function sharesOf(times: ReadonlyMap<string, number>, n: number): { files: string[][]; totals: number[] } {
  if (!Number.isInteger(n) || n < 1) throw new Error(`a share count must be a whole number from 1, not ${n}`)
  const files: string[][] = Array.from({ length: n }, () => [])
  const totals = Array.from({ length: n }, () => 0)
  const order = [...times].toSorted((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))

  for (const [file, ms] of order) {
    const k = totals.indexOf(Math.min(...totals))

    files[k]?.push(file)
    totals[k] = (totals[k] ?? 0) + ms
  }

  return { files: files.map(f => f.toSorted()), totals }
}

/**
 * The share a TEST_SHARD value names.
 * @param value `k/n`, such as `1/2`
 * @returns k and n
 */
export function parseShard(value: string): { k: number; n: number } {
  const m = /^([1-9]\d*)\/([1-9]\d*)$/.exec(value)
  const k = Number(m?.[1])
  const n = Number(m?.[2])

  if (m === null || k > n) throw new Error(`TEST_SHARD must be k/n with 1 <= k <= n, such as 1/2, not "${value}"`)

  return { k, n }
}

/** Each test file's time alone from tools/ci/test-times.json, for the test files tracked now. */
function timesOf(root: string): Map<string, number> {
  const saved: unknown = JSON.parse(readFileSync(join(root, TIMES), 'utf8'))
  const ms = typeof saved === 'object' && saved !== null && 'ms' in saved && typeof saved.ms === 'object' && saved.ms !== null ? saved.ms : {}
  const out = new Map<string, number>()

  for (const f of tracked(root).filter(isTest)) {
    const t: unknown = (ms as Record<string, unknown>)[f]

    if (typeof t !== 'number') throw new Error(`${TIMES} has no time for ${f}: run \`bun tools/ci/shard.ts measure\``)
    out.set(f, t)
  }

  return out
}

/**
 * A copy of the plugin holding the given test files and no others.
 * @param root the repository root
 * @param tests the test files to keep
 * @returns the copy's folder
 */
function copyWith(root: string, tests: readonly string[]): string {
  const dir = mkdtempSync(join(tmpdir(), 'gf-shard-'))
  const keep = new Set(tests)

  for (const f of tracked(root)) {
    if (!PLUGIN.some(re => re.test(f)) || (isTest(f) && !keep.has(f))) continue
    mkdirSync(dirname(join(dir, f)), { recursive: true })
    cpSync(join(root, f), join(dir, f))
  }

  return dir
}

const claudeTest = (dir: string): number => spawnSync('claude', ['plugin', 'test', dir], { stdio: 'inherit', shell: process.platform === 'win32' }).status ?? 1

const fail = (what: string): never => {
  throw new Error(`shard self-test: ${what}`)
}

function selfTest(): void {
  const times = new Map([
    ['tests/a.test.ts', 10],
    ['tests/b.test.ts', 7],
    ['tests/c.test.ts', 6],
    ['tests/d.test.ts', 5],
    ['tests/e.test.ts', 2]
  ])
  const { files, totals } = sharesOf(times, 2)

  // By hand: a (10) and b (7) open the shares; c goes to b's (7 < 10: 13), d to a's (10 < 13: 15), e to b's (13 < 15: 15).
  if (
    JSON.stringify(files) !==
    JSON.stringify([
      ['tests/a.test.ts', 'tests/d.test.ts'],
      ['tests/b.test.ts', 'tests/c.test.ts', 'tests/e.test.ts']
    ])
  )
    fail(`two shares of five files: ${JSON.stringify(files)}`)
  if (JSON.stringify(totals) !== '[15,15]') fail(`their totals: ${JSON.stringify(totals)}`)
  if (sharesOf(times, 3).files.flat().toSorted().join() !== [...times.keys()].join()) fail('three shares are not a partition')
  if (sharesOf(times, 1).files[0]?.length !== 5) fail('one share is not every file')
  if (JSON.stringify(parseShard('2/3')) !== '{"k":2,"n":3}') fail('2/3 read wrong')
  for (const bad of ['0/2', '3/2', '1', '1/0', 'a/b', '']) {
    try {
      parseShard(bad)
      fail(`TEST_SHARD "${bad}" passed`)
    } catch (error: unknown) {
      if (String(error).includes('self-test')) throw error
    }
  }
  console.log('shard self-test: ok')
}

const [mode, arg] = process.argv.slice(2)

if (!import.meta.main) {
  // Imported by nothing yet; the commands below run only from the command line.
} else if (mode === '--self-test') {
  selfTest()
} else if (mode === '--check') {
  const times = timesOf(ROOT)
  const { files, totals } = sharesOf(times, 2)

  console.log(
    `shard: ${times.size} test files timed; two shares of ${files.map(f => f.length).join(' and ')} files, ${totals.map(t => (t / 1000).toFixed(1)).join(' s and ')} s alone`
  )
} else if (mode === 'plan' && arg !== undefined) {
  const { k, n } = parseShard(arg)
  const { files, totals } = sharesOf(timesOf(ROOT), n)

  console.log(
    `share ${k} of ${n}: ${files[k - 1]?.length} files, ${((totals[k - 1] ?? 0) / 1000).toFixed(1)} s alone (shares: ${totals.map(t => (t / 1000).toFixed(1)).join(', ')} s)`
  )
  for (const f of files[k - 1] ?? []) console.log(`  ${f}`)
} else if (mode === 'run') {
  const value = process.env['TEST_SHARD'] ?? ''

  if (value === '') process.exit(claudeTest('.'))
  const { k, n } = parseShard(value)
  const share = sharesOf(timesOf(ROOT), n).files[k - 1] ?? []
  const dir = copyWith(ROOT, share)

  console.log(`shard ${k}/${n}: ${share.length} test files, from a copy at ${dir}`)
  const code = claudeTest(dir)

  rmSync(dir, { recursive: true, force: true })
  process.exit(code)
} else if (mode === 'measure') {
  const ms: Record<string, number> = {}

  for (const f of tracked(ROOT).filter(isTest)) {
    const dir = copyWith(ROOT, [f])
    const t0 = performance.now()
    const code = spawnSync('claude', ['plugin', 'test', dir], { encoding: 'utf8', shell: process.platform === 'win32' }).status

    ms[f] = Math.round(performance.now() - t0)
    rmSync(dir, { recursive: true, force: true })
    console.log(`${String(ms[f]).padStart(7)} ms  ${f}${code === 0 ? '' : '  (failed alone)'}`)
  }
  writeFileSync(
    join(ROOT, TIMES),
    `${JSON.stringify({ about: 'Each test file run alone (claude plugin test on a copy holding only it), in ms: what tools/ci/shard.ts balances shares by. Refresh with `bun tools/ci/shard.ts measure`.', ms }, null, 2)}\n`
  )
} else {
  console.error('usage: bun tools/ci/shard.ts run | plan <k/n> | measure | --check | --self-test')
  process.exit(2)
}
