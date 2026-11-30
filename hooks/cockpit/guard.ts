// The path guard (SECURITY.md, T2 and T3): which files Cockpit may read, and how it runs git. A file is read only when
// it lands inside the session's folder once every link is followed, its case compared as the disk compares it; a
// place that cannot be told is never read. Git runs from an argument list, never a shell, a path always after `--`, and
// is given up after 5 s. hooks/cockpit/work.ts and hooks/cockpit/history/snapshots.ts read files only through it.
// A change here needs a maintainer's eye (.github/labels.yml).
import type { EngineInterface } from 'claude-code'

import { isAtHome, onDisk } from '../shared/url'
import { runProgram } from '../shared/run'

const GIT_TIMEOUT_MS = 5_000 // a git call that takes longer is given up: FILES falls back to the commands' targets

/** Whether a platform's disk ignores case in a path: Windows' and macOS's; any other, or one not known, compares exactly. */
export const isCaselessOn = (platform: string | undefined): boolean => platform === 'windows' || platform === 'macos'

/**
 * What every `git diff` here says first: no external diff tool (`diff.external`, a `diff.<driver>.command`) and no
 * text converter (`diff.<driver>.textconv`), each a program a repository's config names. A clean filter has no such
 * switch: git runs in a folder outside the project only once the person let a command there run (work.ts, otherTree).
 */
export const NO_DIFF_PROGRAMS: readonly string[] = ['--no-ext-diff', '--no-textconv']

/** git's arguments for one file's diff against HEAD: the path after `--`, so a name such as `-x` is never an option. */
export const diffArgs = (path: string): string[] => ['diff', ...NO_DIFF_PROGRAMS, 'HEAD', '--', path]

/** git's arguments for the work tree's changed files against HEAD, with their line counts. */
export const NUMSTAT_ARGS: readonly string[] = ['diff', ...NO_DIFF_PROGRAMS, '--numstat', '-z', '--no-renames', 'HEAD', '--']

/** A path with forward slashes and no trailing one; Windows' long forms (`\\?\D:\…`, `\\?\UNC\host\…`) as plain ones. */
export const slashed = (path: string): string =>
  path
    .replace(/^\\\\\?\\UNC\\/i, '\\\\')
    .replace(/^\\\\\?\\/, '')
    .replaceAll('\\', '/')
    .replace(/\/+$/, '')

/** A folder as a command's `cwd` takes it: a drive's or the filesystem's root keeps its slash (`C:/`, `/`). */
export const asFolder = (path: string): string => (path.length === 0 || /^[A-Za-z]:$/.test(path) ? `${path}/` : path)

/**
 * Whether the session's disk ignores case in a path: Windows' and macOS's do. Linux and WSL compare exactly, and so
 * does a platform not known: a path that differs only in case is then another one, outside, never read.
 * @param $ the engine interface
 * @returns true on Windows and macOS
 */
export async function ignoresCase($: EngineInterface): Promise<boolean> {
  // The platform does not change in a session: asked once, so a call's snapshot waits on one round trip fewer.
  caseAnswer ??= (async () => {
    try {
      return isCaselessOn((await $.session.info()).platform)
    } catch {
      return false // a platform that cannot be read is not known: exact, the side that reads nothing it should not
    }
  })()

  return caseAnswer
}

/** Whether the disk ignores case, once asked. */
let caseAnswer: Promise<boolean> | undefined

/** A path as it is compared: slashes and long forms aside, its case kept where the disk keeps it. */
export const compared = (path: string, isCaseless: boolean): string => (isCaseless ? slashed(path).toLowerCase() : slashed(path))

/** Whether a real path is the path Git names, slashes and long forms aside, and case where the disk ignores it. */
export const isSame = (real: string | null | undefined, path: string, isCaseless: boolean): boolean =>
  real !== undefined && real !== null && compared(real, isCaseless) === compared(path, isCaseless)

/**
 * What every git run here sets over the host's environment: the repository's fsmonitor program off. `git diff` and
 * `git ls-files` run a repository's `core.fsmonitor` command (git 2.54). Set as git's environment config
 * (GIT_CONFIG_COUNT), not `-c`, so the command line stays git's own: `$.process.run`'s `env` is set over the host's
 * own environment (the engine's ProcessRunInit), so PATH and the rest stay as they are.
 */
export const GIT_ENV: Readonly<Record<string, string>> = { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'core.fsmonitor', GIT_CONFIG_VALUE_0: 'false' }

/**
 * A git command in the work tree, given up after 5 s: a hung git (a lock, a network drive) never holds the session.
 * git runs by its absolute path, never a `git.exe` in the work tree (shared/run.ts), and the repository's fsmonitor program
 * never runs (`GIT_ENV`).
 * @param $ the engine interface
 * @param args git's arguments
 * @param cwd where it runs
 * @returns what it printed
 */
export async function git($: EngineInterface, args: readonly string[], cwd: string): Promise<Awaited<ReturnType<EngineInterface['process']['run']>>> {
  const ran = runProgram($, ['git', ...args], { cwd, env: { ...GIT_ENV }, timeoutMs: GIT_TIMEOUT_MS })
  // The engine kills a child past its timeout; this also gives up on a call that never comes back. A timer, not a
  // `$.clock.sleep`: a sleep is the hook's own time, and one left running would charge the hook's budget for it.
  let timer: { cancel: () => void } | undefined
  const late = new Promise<never>((_, reject) => {
    timer = $.clock.after(GIT_TIMEOUT_MS, () => reject(new Error(`git ${args.join(' ')} timed out after ${GIT_TIMEOUT_MS} ms`)))
  })

  try {
    return await Promise.race([ran, late])
  } finally {
    timer?.cancel()
  }
}

/** The home folder, read once: where `~` is for a `$.fs` call. */
let home: Promise<string | undefined> | undefined

/**
 * Where a path is on disk, for a `$.fs` call: `~` and the home variables expand to the home folder (`USERPROFILE` on
 * Windows, `HOME` on POSIX, read only for such a path); any other relative path is from the session's folder.
 * @param $ the engine interface
 * @param path the path, as shown or as a call named it
 * @param cwd the session's folder
 * @returns the absolute path
 */
export async function diskPath($: EngineInterface, path: string, cwd: string): Promise<string> {
  if (!isAtHome(path)) return onDisk(path, cwd, undefined)

  home ??= (async () => (await $.env.get('USERPROFILE')) ?? (await $.env.get('HOME')))()

  return onDisk(path, cwd, await home)
}

/** Where a path lands, every link followed (`$.fs.stat`); null when nothing is there, undefined when it cannot be told. */
export async function realPath($: EngineInterface, path: string): Promise<string | null | undefined> {
  try {
    return (await $.fs.stat(path, { resolve: true })).realPath
  } catch (error: unknown) {
    // A look that failed for another reason cannot place the file: the guard denies it, as it denies a refused look.
    return error instanceof Error && error.message.endsWith(' failed: ENOENT') ? null : undefined
  }
}

/**
 * Whether a file the session's folder names lands outside that folder once links are followed (a link or junction in
 * the project to elsewhere, SEC-T3), or where it lands cannot be told. A file not there yet lands nowhere: nothing to
 * read.
 * @param $ the engine interface
 * @param path the file, as the pane names it
 * @param cwd the session's folder
 * @param isCaseless whether the disk ignores case (`ignoresCase`), read once for the whole diff
 * @returns true when it must not be read
 */
export async function landsOutside($: EngineInterface, path: string, cwd: string, isCaseless: boolean): Promise<boolean> {
  return (await placeOf($, path, cwd, isCaseless)).isOutside
}

/**
 * Where a file the session's folder names lands, and its size, from one look: whether it must not be read (as
 * `landsOutside`), and its size in bytes (undefined when nothing is there yet).
 * @param $ the engine interface
 * @param path the file, as the pane names it
 * @param cwd the session's folder
 * @param isCaseless whether the disk ignores case
 * @returns the two
 */
export async function placeOf($: EngineInterface, path: string, cwd: string, isCaseless: boolean): Promise<{ isOutside: boolean; size: number | undefined }> {
  const [file, root] = await Promise.all([statOf($, await diskPath($, path, cwd)), realPath($, cwd)])

  return placeFrom(file, root, isCaseless)
}

/**
 * The guard's decision from the two looks: a file not there yet lands nowhere and may be read when it comes; a file
 * or a session's folder whose place cannot be told must not be read; any other file must land inside the folder, once
 * links are followed, its case compared as the disk compares it.
 * @param file the file's look (`$.fs.stat` with links followed): null when nothing is there, undefined when it failed
 * @param root where the session's folder lands: null or undefined when it cannot be told
 * @param isCaseless whether the disk ignores case
 * @returns whether it must not be read, and its size
 */
export function placeFrom(
  file: { size: number; realPath?: string | null | undefined } | null | undefined,
  root: string | null | undefined,
  isCaseless: boolean
): { isOutside: boolean; size: number | undefined } {
  if (file === null) return { isOutside: false, size: undefined }
  if (file === undefined || file.realPath === undefined || file.realPath === null || root === undefined || root === null)
    return { isOutside: true, size: undefined }

  return { isOutside: !compared(file.realPath, isCaseless).startsWith(`${compared(root, isCaseless)}/`), size: file.size }
}

/** A path's look, every link followed: null when nothing is there, undefined when it cannot be told. */
async function statOf($: EngineInterface, path: string): Promise<{ size: number; realPath?: string | null | undefined } | null | undefined> {
  try {
    return await $.fs.stat(path, { resolve: true })
  } catch (error: unknown) {
    return error instanceof Error && error.message.endsWith(' failed: ENOENT') ? null : undefined
  }
}
