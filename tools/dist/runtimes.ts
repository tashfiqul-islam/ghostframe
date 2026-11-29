// The built status line on every runtime it supports (docs/development/testing.md): Bun, and Node from 22.3. On each,
// the script the dist branch ships draws the same lines as on Bun, and its git refresh, which runs this same runtime
// again in a process of its own, writes git's answer, which the next line draws. The specs (bun test ./statusline)
// test the source on Bun; this tests the built file on each runtime.
//
//   bun tools/dist/runtimes.ts             Bun, then each Node in GF_NODES (CI: 22.3.0 and 24), or else the node on PATH
//   bun tools/dist/runtimes.ts --self-test
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'

import { buildStatusline } from './build'

const REPO = join(import.meta.dirname, '..', '..')

/** How long a git refresh may take to write its answer. */
const REFRESH_MS = 15_000

/** A runtime: its name in the report, and the command that runs a script with it. */
type Runtime = { name: string; argv: string[] }

/**
 * The environment that points the status line's cache folder (statusline/io.ts, cacheDir) at a folder of the caller's:
 * LOCALAPPDATA on Windows, XDG_CACHE_HOME on Linux, and the home folder on macOS, whose cache is ~/Library/Caches.
 * @param dir the folder
 * @returns the variables to set
 */
export const cacheEnv = (dir: string): Record<string, string> => ({
  LOCALAPPDATA: dir,
  XDG_CACHE_HOME: dir,
  ...(process.platform === 'darwin' ? { HOME: dir } : {})
})

/**
 * Runs the script once, as Claude Code does: the session's JSON on stdin.
 * @param rt the runtime
 * @param script the built script
 * @param repo the folder the session is in
 * @param cache the cache folder
 * @returns what it printed
 */
function draw(rt: Runtime, script: string, repo: string, cache: string): string {
  const stdin = JSON.stringify({ workspace: { current_dir: repo }, model: { display_name: 'Opus' }, context_window: { used_percentage: 41 } })
  const r = spawnSync(rt.argv[0] ?? '', [...rt.argv.slice(1), script], {
    input: stdin,
    encoding: 'utf8',
    env: { ...process.env, COLUMNS: '160', GF_ICONS: '0', ...cacheEnv(cache) }
  })

  if (r.status !== 0 || r.stdout.trim() === '') throw new Error(`${rt.name}: the status line exited ${r.status}: ${r.stderr}`)

  return r.stdout
}

/**
 * Waits for git's answer for a folder in a cache folder: the refresh the first draw started.
 * @param cache the cache folder
 * @returns whether the answer says the folder is dirty
 */
function answer(cache: string): boolean {
  const until = performance.now() + REFRESH_MS

  for (;;) {
    for (const f of readdirSync(cache, { recursive: true, encoding: 'utf8' }).filter(n => /git-[0-9a-f]{8}\.json$/.test(n))) {
      try {
        const c: unknown = JSON.parse(readFileSync(join(cache, f), 'utf8'))

        if (typeof c === 'object' && c !== null && 'at' in c && 'dirty' in c && typeof c.dirty === 'boolean') return c.dirty
      } catch {
        // being written
      }
    }
    if (performance.now() > until) throw new Error(`no git answer in ${cache} within ${REFRESH_MS} ms: the refresh did not run`)
    Bun.sleepSync(50)
  }
}

/** A repository with one commit and one untracked file: dirty. */
function dirtyRepo(dir: string): string {
  const repo = join(dir, 'repo')
  const git = (...args: string[]): void => {
    const r = spawnSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8' })

    if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`)
  }

  mkdirSync(repo, { recursive: true })
  git('init', '-q', '-b', 'main')
  writeFileSync(join(repo, 'a.txt'), 'a\n')
  git('add', 'a.txt')
  git('commit', '-q', '-m', 'a')
  writeFileSync(join(repo, 'b.txt'), 'b\n')

  return repo
}

/**
 * How Node reads a `.js` file: by the `type` of the nearest package.json above it (CommonJS when there is none).
 * @param file the file
 * @returns `module` or `commonjs`, and the package.json that decides it
 */
export function moduleTypeOf(file: string): { type: 'module' | 'commonjs'; from: string | null } {
  for (let dir = dirname(file); ; dir = dirname(dir)) {
    const pkg = join(dir, 'package.json')

    if (existsSync(pkg)) {
      const p: unknown = JSON.parse(readFileSync(pkg, 'utf8'))

      return { type: typeof p === 'object' && p !== null && 'type' in p && p.type === 'module' ? 'module' : 'commonjs', from: pkg }
    }
    if (dirname(dir) === dir) return { type: 'commonjs', from: null }
  }
}

/**
 * Checks the built script on each runtime against Bun's lines. It sits where an install puts it, a folder of its own
 * with its package.json, under a folder whose package.json says `"type": "module"`, as a user's home folder may: the
 * script is CommonJS, and must be read as CommonJS there.
 * @param runtimes Bun first, then the others
 * @returns one line per runtime
 */
async function check(runtimes: readonly Runtime[]): Promise<string[]> {
  const dir = mkdtempSync(join(tmpdir(), 'gf-runtimes-'))

  try {
    const script = join(dir, 'ghostframe', 'statusline.js')

    writeFileSync(join(dir, 'package.json'), `${JSON.stringify({ type: 'module' })}\n`)
    mkdirSync(dirname(script))
    await buildStatusline(REPO, script)
    const read = moduleTypeOf(script)

    if (read.type !== 'commonjs') throw new Error(`Node would read the built status line as an ES module, by ${read.from ?? 'no package.json'}`)
    const repo = dirtyRepo(dir)
    const lines: string[] = []
    let expected: { first: string; second: string } | undefined

    for (const [i, rt] of runtimes.entries()) {
      const cache = join(dir, `cache-${i}`)

      mkdirSync(cache)
      const t0 = performance.now()
      const first = draw(rt, script, repo, cache)
      const ms = performance.now() - t0

      if (!answer(cache)) throw new Error(`${rt.name}: the refresh read the repository as clean`)
      const second = draw(rt, script, repo, cache)

      if (second === first) throw new Error(`${rt.name}: the line after git's answer is the line before it`)
      expected ??= { first, second }
      if (first !== expected.first || second !== expected.second)
        throw new Error(`${rt.name}: draws another line than ${runtimes[0]?.name}:\n${JSON.stringify(second)}\n${JSON.stringify(expected.second)}`)
      lines.push(`${rt.name}: the same lines as ${runtimes[0]?.name}, and the git refresh ran (first draw ${ms.toFixed(0)} ms)`)
    }

    return lines
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const fail = (what: string): never => {
  throw new Error(`runtimes self-test: ${what}`)
}

/** The oldest Node the status line runs on (hooks/statusline/command.ts, runtimeOf). */
const NODE_MIN: readonly [number, number] = [22, 3]

/**
 * Whether a Node version is one the status line runs on.
 * @param version `process.version`, such as `v22.22.2`
 * @returns true from 22.3
 */
export function isSupported(version: string): boolean {
  const [major = 0, minor = 0] = version.replace(/^v/, '').split('.').map(Number)

  return major > NODE_MIN[0] || (major === NODE_MIN[0] && minor >= NODE_MIN[1])
}

const runtime = (p: { path: string; version: string }): Runtime => ({ name: `Node ${p.version.replace(/^v/, '')}`, argv: [p.path] })

/**
 * The Nodes to check: each in GF_NODES (CI sets it, one path per Node, split like PATH), which must all run; or else
 * the `node` on PATH, skipped with a reason when there is none or it is older than 22.3.
 * @param list GF_NODES
 * @param onPath the `node` on PATH, or null
 * @param probe a Node's own path and version, from running it
 * @returns the runtimes, or why there are none
 */
export function nodesOf(
  list: string | undefined,
  onPath: string | null,
  probe: (node: string) => { path: string; version: string } | null
): { nodes: Runtime[] } | { skip: string } {
  if (list !== undefined && list !== '') {
    return {
      nodes: list.split(delimiter).map(n => {
        const p = probe(n)

        if (p === null) throw new Error(`GF_NODES names ${n}, which does not run`)
        if (!isSupported(p.version)) throw new Error(`GF_NODES names ${n}, Node ${p.version}, older than the status line's 22.3`)

        return runtime(p)
      })
    }
  }
  const p = onPath === null ? null : probe(onPath)

  if (p === null) return { skip: 'no node on PATH, so the status line runs on Bun alone here; CI runs it on Node 22.3.0 and 24' }
  if (!isSupported(p.version)) return { skip: `node on PATH is ${p.version}, older than the status line's 22.3, so it is skipped` }

  return { nodes: [runtime(p)] }
}

/**
 * A Node's real path and version, from running it: a version manager's shim resolves to the Node behind it, so a draw
 * that points LOCALAPPDATA at a scratch cache never runs the shim, which would look for its installs there.
 * @param node the command or path
 * @returns its path and version, or null when it does not run
 */
function probeNode(node: string): { path: string; version: string } | null {
  const r = spawnSync(node, ['-p', 'JSON.stringify([process.execPath, process.version])'], { encoding: 'utf8' })
  const out: unknown = r.status === 0 ? JSON.parse(r.stdout) : null

  return Array.isArray(out) && typeof out[0] === 'string' && typeof out[1] === 'string' ? { path: out[0], version: out[1] } : null
}

// The self-test's Nodes, by name, and how it prints what nodesOf found.
const FAKE: Readonly<Record<string, { path: string; version: string }>> = {
  old: { path: '/n/old', version: 'v22.2.0' },
  a: { path: '/n/22', version: 'v22.22.2' },
  b: { path: '/n/24', version: 'v24.22.3' }
}
const probe = (n: string): { path: string; version: string } | null => FAKE[n] ?? null
const names = (r: ReturnType<typeof nodesOf>): string => ('skip' in r ? `skip: ${r.skip}` : r.nodes.map(n => `${n.name}@${n.argv[0]}`).join())

function selfTest(): void {
  const tmp = mkdtempSync(join(tmpdir(), 'gf-runtimes-self-'))

  try {
    mkdirSync(join(tmp, 'a', 'b'), { recursive: true })
    writeFileSync(join(tmp, 'package.json'), '{"type":"module"}')
    if (moduleTypeOf(join(tmp, 'a', 'b', 's.js')).type !== 'module') fail('a "type": "module" two folders up was not found')
    writeFileSync(join(tmp, 'a', 'b', 'package.json'), '{"type":"commonjs"}')
    if (moduleTypeOf(join(tmp, 'a', 'b', 's.js')).type !== 'commonjs') fail('the package.json beside the file did not decide')
    writeFileSync(join(tmp, 'a', 'b', 'package.json'), '{}')
    if (moduleTypeOf(join(tmp, 'a', 'b', 's.js')).type !== 'commonjs') fail('a package.json with no type is not CommonJS')
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
  if (names(nodesOf(['a', 'b'].join(delimiter), null, probe)) !== 'Node 22.22.2@/n/22,Node 24.22.3@/n/24') fail('GF_NODES with two nodes')
  if (names(nodesOf(undefined, 'b', probe)) !== 'Node 24.22.3@/n/24') fail('the node on PATH')
  if (!names(nodesOf(undefined, null, probe)).startsWith('skip: no node on PATH')) fail('no node: skip')
  if (!names(nodesOf('', 'old', probe)).startsWith('skip: node on PATH is v22.2.0')) fail('an old node on PATH: skip')
  if (!isSupported('v22.3.0') || isSupported('v22.2.9') || !isSupported('v23.0.0') || isSupported('v20.19.0')) fail('the 22.3 floor')
  for (const list of ['old', 'missing']) {
    try {
      nodesOf(list, null, probe)
      fail(`GF_NODES=${list} passed`)
    } catch (error: unknown) {
      if (String(error).includes('self-test')) throw error
    }
  }
  console.log('runtimes self-test: ok')
}

if (import.meta.main) {
  if (process.argv[2] === '--self-test') {
    selfTest()
  } else {
    const found = nodesOf(process.env['GF_NODES'], Bun.which('node'), probeNode)

    if ('skip' in found) console.log(`runtimes: ${found.skip}`)
    const nodes = 'skip' in found ? [] : found.nodes

    for (const line of await check([{ name: `Bun ${Bun.version}`, argv: [process.execPath] }, ...nodes])) console.log(line)
  }
}
