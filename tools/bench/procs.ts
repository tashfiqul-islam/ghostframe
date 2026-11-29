// The processes a benchmark phase can leave running: the status line's git refreshes (`… --git-refresh <dir> <cache>`,
// detached, so nothing waits on them) and the git they run. The Benchmark budgets check logs them before each harness
// run, and the status line phase waits for its refreshes to end before the next phase starts (tools/bench/run.ts).
import { spawnSync } from 'node:child_process'

/** One running process: its id and its command line. */
export type Proc = { pid: number; command: string }

/**
 * Every running process whose command line matches, with this process left out.
 * @param match what to look for in a command line
 * @returns the processes
 */
export function processes(match: (command: string) => boolean): Proc[] {
  const r =
    process.platform === 'win32'
      ? spawnSync('powershell', ['-NoProfile', '-Command', 'Get-CimInstance Win32_Process | ForEach-Object { "$($_.ProcessId)`t$($_.CommandLine)" }'], {
          encoding: 'utf8'
        })
      : spawnSync('ps', ['-eo', 'pid=,args='], { encoding: 'utf8' })

  if (r.status !== 0) throw new Error(`listing processes failed: ${r.stderr}`)

  return r.stdout
    .split('\n')
    .map(line => {
      // `<pid><tab><command>` on Windows, `<pid> <command>` from ps: \s+ takes either.
      const m = /^\s*(\d+)\s+(.*)$/.exec(line.trim())

      return m === null ? null : { pid: Number(m[1]), command: (m[2] ?? '').trim() }
    })
    .filter((p): p is Proc => p !== null && p.pid !== process.pid && match(p.command))
}

/** A status line refresh, or a git it runs (the refresh runs git with --no-optional-locks). */
export const isLeftover = (command: string): boolean => command.includes('--git-refresh') || /\bgit(\.exe)?["']?\s.*--no-optional-locks/.test(command)

/** How long the status line phase may wait for its refreshes to end. */
export const SETTLE_REFRESHES_MS = 10_000

/**
 * Waits until no status line refresh this benchmark started is running: one whose command line names the benchmark's
 * own cache folder, so a status line of a session open beside it is never waited on. Its git ends with it.
 * @param scope the benchmark's scratch folder, which every cache folder it gives a run is under
 * @param ms how long to wait at most
 * @returns how long it waited, ms
 */
export function waitForRefreshes(scope: string, ms: number = SETTLE_REFRESHES_MS): number {
  const t0 = performance.now()
  const ours = (command: string): boolean => command.includes('--git-refresh') && command.includes(scope)

  for (;;) {
    const left = processes(ours)

    if (left.length === 0) return performance.now() - t0
    if (performance.now() - t0 > ms)
      throw new Error(
        `the status line phase left ${left.length} refresh process(es) running after ${ms} ms:\n${left.map(p => `  ${p.pid} ${p.command}`).join('\n')}`
      )
    Bun.sleepSync(50)
  }
}
