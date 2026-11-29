// The built status line on every runtime it supports (docs/development/testing.md): Bun, and each Node version
// mise.toml pins, by the path mise installed it at. On each, the script the dist branch ships draws the same line as on Bun, and
// its git refresh, which runs this same runtime again in a process of its own, writes git's answer, which the next
// line draws. The specs (bun test ./statusline) test the source on Bun; this tests the built file everywhere.
//
//   bun tools/dist/runtimes.ts             Bun, then every Node in mise.toml
//   bun tools/dist/runtimes.ts --self-test
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { buildStatusline } from './build'

const REPO = join(import.meta.dirname, '..', '..')

/** How long a git refresh may take to write its answer. */
const REFRESH_MS = 15_000

/** A runtime: its name in the report, and the command that runs a script with it. */
type Runtime = { name: string; argv: string[] }

/**
 * Each Node version mise.toml pins.
 * @param toml mise.toml's text
 * @returns the versions, in the file's order
 */
export function nodeVersions(toml: string): string[] {
  const tools: unknown = (Bun.TOML.parse(toml) as Record<string, unknown>)['tools']
  const node: unknown = typeof tools === 'object' && tools !== null ? (tools as Record<string, unknown>)['node'] : undefined
  const versions = typeof node === 'string' ? [node] : Array.isArray(node) ? node : []

  if (versions.length === 0 || !versions.every(v => typeof v === 'string')) throw new Error('mise.toml pins no node version under [tools]')

  return versions
}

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
    env: { ...process.env, COLUMNS: '160', GF_ICONS: '0', LOCALAPPDATA: cache, XDG_CACHE_HOME: cache }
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
 * Checks the built script on each runtime against Bun's lines.
 * @param runtimes Bun first, then the others
 * @returns one line per runtime
 */
async function check(runtimes: readonly Runtime[]): Promise<string[]> {
  const dir = mkdtempSync(join(tmpdir(), 'gf-runtimes-'))

  try {
    const script = join(dir, 'statusline.js')

    await buildStatusline(REPO, script)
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

function selfTest(): void {
  if (nodeVersions('[tools]\nbun = "1.4.4"\nnode = ["22.22.2", "24.22.3"]\n').join() !== '22.22.2,24.22.3') fail('two node versions')
  if (nodeVersions('[tools]\nnode = "24.22.3"\n').join() !== '24.22.3') fail('one node version')
  try {
    nodeVersions('[tools]\nbun = "1.4.4"\n')
    fail('a mise.toml with no node passed')
  } catch (error: unknown) {
    if (String(error).includes('self-test')) throw error
  }
  console.log('runtimes self-test: ok')
}

if (import.meta.main) {
  if (process.argv[2] === '--self-test') {
    selfTest()
  } else {
    // Each node by its path, found once: a draw points LOCALAPPDATA at a scratch cache, and mise run under that would
    // look for its installs there.
    const node = nodeVersions(readFileSync(join(REPO, 'mise.toml'), 'utf8')).map(v => {
      const r = spawnSync('mise', ['which', 'node', '--tool', `node@${v}`], { encoding: 'utf8', shell: process.platform === 'win32' })

      if (r.status !== 0) throw new Error(`node ${v} is not installed: run \`mise install\` (${r.stderr.trim()})`)

      return { name: `Node ${v}`, argv: [r.stdout.trim()] }
    })

    for (const line of await check([{ name: `Bun ${Bun.version}`, argv: [process.execPath] }, ...node])) console.log(line)
  }
}
