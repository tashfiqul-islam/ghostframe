// The status line's run time (docs/development/performance.md): one run from process start to its last byte, in its
// forms: the source under `bun run`; the script `/ghostframe-statusline install` copies (the dist branch's, built by
// tools/dist/build.ts), run by Bun and by Node. Each cold (its git cache empty, so git runs) and warm (git's answer
// cached), in this repo and in the 40,000-file fixture repo. Process start alone (an empty program of the same form)
// and git alone are timed beside them, so the remainder is the render.
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { buildStatusline } from '../dist/build.ts'
import { cacheEnv } from '../dist/runtimes.ts'
import { waitForRefreshes } from './procs.ts'
import { BUDGETS } from './budgets.ts'

const REPO = resolve(import.meta.dirname, '..', '..')
const RUNS = 15

/** One form's timings, ms. */
export type FormTimes = {
  form: string
  repo: string
  startP50: number
  coldP50: number
  coldP95: number
  warmP50: number
  warmP95: number
  gitP50: number
  /** Every cold and warm run's time, for tools/bench/compare.ts to pool over the benchmark's runs. */
  cold: number[]
  warm: number[]
}

const p = (ms: readonly number[], q: number): number => {
  const s = ms.toSorted((a, b) => a - b)

  return s[Math.min(s.length - 1, Math.max(0, Math.ceil(q * s.length) - 1))] ?? 0
}

/** How long a refresh a run started may take to write git's answer before the benchmark gives up. */
const SETTLE_MS = 30_000

/**
 * Waits, untimed, until every git answer in a cache folder is written: a status line that asks git in a process of
 * its own (statusline/io.ts, spawnRefresh) leaves that process running after its render, and the next run timed beside
 * it would pay for its git. A cache whose answers were written by the render itself is settled at once.
 * @param cache the cache folder the runs were given (LOCALAPPDATA, XDG_CACHE_HOME)
 */
function settle(cache: string): void {
  const answered = (): boolean =>
    readdirSync(cache, { recursive: true, encoding: 'utf8' })
      .filter(f => /(^|[\\/])git-[^\\/]*\.json$/.test(f))
      .every(f => {
        try {
          const c = JSON.parse(readFileSync(join(cache, f), 'utf8')) as { at?: unknown; asked?: unknown }

          return typeof c.at === 'number' && !(typeof c.asked === 'number' && c.asked > c.at)
        } catch {
          return false // being written
        }
      })
  const until = performance.now() + SETTLE_MS

  while (!answered()) {
    if (performance.now() > until) throw new Error(`the status line's git refresh wrote no answer in ${cache} within ${SETTLE_MS} ms`)
    Bun.sleepSync(20)
  }
}

/** One run's wall time; `anyExit` for git's `--quiet` checks, whose exit 1 is an answer, not a failure. */
const time = (argv: readonly string[], stdin: string, env: Record<string, string>, anyExit = false): number => {
  const t0 = performance.now()
  const r = spawnSync(argv[0] ?? '', argv.slice(1), { input: stdin, env: { ...process.env, ...env }, encoding: 'utf8' })

  if (r.status !== 0 && !(anyExit && r.status === 1)) throw new Error(`${argv.join(' ')} exited ${r.status}: ${r.stderr}`)

  return performance.now() - t0
}

/** The script `/ghostframe-statusline install` copies, run by Bun, and by Node where Bun is not installed. */
export const BUN_FORM = 'bun statusline.js (installed today)'
export const NODE_FORM = 'node statusline.js (installed without Bun)'

/** The Node the benchmark times: BENCH_NODE, or the first `node` on PATH (on CI, Node 22, by setup-node). */
const NODE = process.env['BENCH_NODE'] ?? Bun.which('node')

/**
 * Builds the forms into a scratch folder.
 * @param dir the scratch folder
 * @param plugin the checkout whose status line is built
 * @param only the forms to build, every one when not given
 * @returns each form's command line, and an empty program of the same form
 */
async function build(dir: string, plugin: string, only?: readonly string[]): Promise<{ form: string; run: string[]; empty: string[] }[]> {
  const main = join(plugin, 'statusline', 'main.ts')
  const bundle = join(dir, 'statusline.js')
  const empty = join(dir, 'empty.ts')
  const emptyJs = join(dir, 'empty.mjs')
  const forms = [
    { form: 'bun run main.ts', run: [process.execPath, 'run', main], empty: [process.execPath, 'run', empty] },
    // The dist branch's script, built as the Release workflow builds it.
    { form: BUN_FORM, run: [process.execPath, bundle], empty: [process.execPath, emptyJs] },
    ...(NODE === null ? [] : [{ form: NODE_FORM, run: [NODE, bundle], empty: [NODE, emptyJs] }])
  ].filter(f => only === undefined || only.includes(f.form))

  if (NODE === null && only?.includes(NODE_FORM) === true) throw new Error('no node on PATH for the Node row: install it, or set BENCH_NODE')
  writeFileSync(empty, '\n')
  writeFileSync(emptyJs, '\n')
  if (forms.some(f => f.run.includes(bundle))) await buildStatusline(plugin, bundle)

  return forms
}

/**
 * Times the forms in the given repos.
 * @param repos the folders the status line reports on
 * @param plugin the checkout whose status line is timed, this one when not given
 * @param only the forms to time, every one when not given
 * @returns each form's numbers per repo
 */
/**
 * Whether a checkout's status line draws on Node. One from before it ran on Node (main, until #125 lands) calls Bun's
 * own API: on Node it exits 0 with its fallback line, which says why in the debug log. The Benchmark budgets check
 * asks this of main, and gives both sides the Node row only when main's draws (tools/bench/check.ts).
 * shortcut: drop once main's status line runs on Node.
 * @param plugin the checkout
 * @returns true when it draws its real line on Node
 */
export async function runsOnNode(plugin: string): Promise<boolean> {
  if (NODE === null) return false
  const dir = mkdtempSync(join(tmpdir(), 'gf-statusline-node-'))
  const script = join(dir, 'statusline.js')

  await buildStatusline(plugin, script)
  const r = spawnSync(NODE, [script], {
    input: JSON.stringify({ workspace: { current_dir: REPO } }),
    env: { ...process.env, ...cacheEnv(dir), GF_DEBUG: '1', COLUMNS: '200' },
    encoding: 'utf8'
  })
  const log = readdirSync(dir, { recursive: true, encoding: 'utf8' }).find(f => f.endsWith('debug.log'))
  const fellBack = log !== undefined && readFileSync(join(dir, log), 'utf8').includes('fallback:')

  waitForRefreshes(dir)

  return r.status === 0 && !fellBack
}

export async function measureStatusline(repos: readonly string[], plugin: string = REPO, only?: readonly string[]): Promise<FormTimes[]> {
  const dir = mkdtempSync(join(tmpdir(), 'gf-statusline-'))
  const out: FormTimes[] = []
  const forms = await build(dir, plugin, only)

  for (const repo of repos) {
    const stdin = JSON.stringify({ workspace: { current_dir: repo }, context_window: { used_percentage: 41 }, model: { display_name: 'Opus' } })
    // What the status line's refresh asks git, in its own process and never waited on by a render (statusline/io.ts).
    const git = Array.from({ length: RUNS }, () => time(['git', '-C', repo, '--no-optional-locks', 'diff-index', '--quiet', 'HEAD', '--'], '', {}, true))

    for (const f of forms) {
      const start = Array.from({ length: RUNS }, () => time(f.empty, '', {}))
      // A fresh cache folder per cold run: git's answer is never cached, as at the first draw in a folder.
      const cold = Array.from({ length: RUNS }, (_, i) => {
        const cache = join(dir, 'cold', `${f.form.length}-${i}-${out.length}`)

        mkdirSync(cache, { recursive: true })
        const ms = time(f.run, stdin, { ...cacheEnv(cache), COLUMNS: '200' })

        settle(cache)

        return ms
      })
      const warmCache = join(dir, 'warm', String(out.length))

      mkdirSync(warmCache, { recursive: true })
      time(f.run, stdin, { ...cacheEnv(warmCache), COLUMNS: '200' })
      // Warm means git's answer is cached: wait for the first run's refresh to write it.
      settle(warmCache)
      const warm = Array.from({ length: RUNS }, () => time(f.run, stdin, { ...cacheEnv(warmCache), COLUMNS: '200' }))

      out.push({
        form: f.form,
        repo,
        startP50: p(start, 0.5),
        coldP50: p(cold, 0.5),
        coldP95: p(cold, 0.95),
        warmP50: p(warm, 0.5),
        warmP95: p(warm, 0.95),
        gitP50: p(git, 0.5),
        cold,
        warm
      })
    }
  }
  // A refresh that has written its answer may still be ending, and whatever runs next would be timed with it: the
  // phase ends only when every refresh it started (each names a cache folder under `dir`) has, 10 s at most.
  const waited = waitForRefreshes(dir)

  console.log(`status line: its refreshes ended ${waited.toFixed(0)} ms after its last run`)

  return out
}

if (import.meta.main) {
  const repos = [REPO, ...process.argv.slice(2)]
  const rows = await measureStatusline(repos)

  console.log(`status line, ms (budget ${BUDGETS.statusline.limit} ms per run on Bun, ${BUDGETS.statuslineNode.limit} ms on Node), ${RUNS} runs each:`)
  for (const r of rows) {
    console.log(
      `${r.form.padEnd(44)} ${r.repo.padEnd(34)} start ${r.startP50.toFixed(0).padStart(4)}  git ${r.gitP50.toFixed(0).padStart(4)}  cold p50 ${r.coldP50.toFixed(0).padStart(4)} p95 ${r.coldP95.toFixed(0).padStart(4)}  warm p50 ${r.warmP50.toFixed(0).padStart(4)} p95 ${r.warmP95.toFixed(0).padStart(4)}`
    )
  }
  console.log(`BENCH ${JSON.stringify({ statusline: rows })}`)
}
