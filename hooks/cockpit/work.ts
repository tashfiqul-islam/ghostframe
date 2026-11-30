// What a typed turn worked on, for `[ TODO ]`, `[ FILES ]` and `[ SOURCES ]` (spec E.41 to E.43), kept in $.state.
// hooks/cockpit/log.ts calls these as the main loop's calls end and its turns start.
import { noticeSink } from './switch'
import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { FileChange, TurnRecord, TurnWork } from '../../types'
import { filesFromCommand, filesFromDiff, noteFiles } from './sections/files'
import type { Counted } from './sections/files'
import { isOffProject } from '../shared/url'
import { runProgram } from '../shared/run'
import { asFolder, compared, diffArgs, diskPath, git, GIT_ENV, ignoresCase, isSame, landsOutside, NUMSTAT_ARGS, realPath, slashed } from './guard'
import { DENIED } from '../shared/calls/describe'
import { stripCd } from '../shared/look/command'
import { noteSources, sameUrl } from './sections/sources'
import type { SourcePage } from '../../types'
import { noteTodo, startTodo } from './sections/todo'
import type { Outcome } from './steps/log'
import { remember } from '../shared/held'

const EMPTY: TurnWork = { todo: [], isRevised: false, files: [], sources: [], cited: [] }

// The current (or last) typed turn's work. Change the tag when its fields change.
const work = atom({ plugin: 'ghostframe', key: 'work' } as const, EMPTY, { shape: 'work-1' })

const EDITS = new Set(['Edit', 'MultiEdit', 'Write', 'NotebookEdit'])

// What changed on disk outside Write and Edit (a shell's `printf >> f`, a formatter) is read from Git: the working
// tree against HEAD (`git diff --numstat -z HEAD`, and `git ls-files --others` for new files, their lines counted once) at
// the typed turn's start and after each call that can change files, a shell step's rows being what moved between the
// two. The engine's `$.vcs.diff` answers `unknown` unless another plugin implements it, so Git is run directly.
// Before its first commit Git has seen nothing: every file it lists, staged or not, is new. Outside a Git work tree,
// the files a shell command names as write targets.
// shortcut: the work tree and the last diff live in the module; a reload forgets them, and the next shell step then
// starts from a fresh diff, listing nothing it changed before. Move them to $.state if that matters.
/** A Git work tree as the session sees it: its root, the session's folder spelled the same way, and Git's path between. */
type Tree = { root: string; here: string; prefix: string }
/**
 * The session's Git work tree: unknown until asked, null where there is none (or it cannot be read). `root` and
 * `here` share one spelling, so a file's path from the root is placed against the session's folder; `prefix` is that
 * folder from the root as Git says it (`app/`, or empty).
 */
let copy: Tree | null | undefined
/** The session's folder, as the last turn or call gave it: where a file's diff is read (`workDiff`). */
let lastCwd: string | undefined
/** The work tree's diff after the last call that could change files. */
let lastDiff: Counted[] | undefined
/** The work tree's diff at the typed turn's start: what was changed before the turn. */
let startDiff: Diff | undefined
/** The start diff's paths, from the root: asked for each file a diff is opened for. */
let startPaths = new Set<string>()
/** A diff: the work tree, its changed and new files, and how many new files the listing left out (`many`: not known). */
type Diff = Tree & { files: Counted[]; more: number | 'many' }

/** The session's folder, as the last turn or call gave it. */
export const cwdNow = (): string | undefined => lastCwd

/**
 * Whether a file had changes from before the turn, as Git saw the work tree at the typed turn's start.
 * @param path the file, from the session's folder
 * @returns true or false; undefined where there is no Git work tree to say
 */
export function wasChangedBefore(path: string): boolean | undefined {
  if (startDiff === undefined) return undefined

  return startPaths.has(`${startDiff.prefix}${path}`)
}

// A big untracked folder (a cache, node_modules before its .gitignore, build output) lists tens of thousands of files,
// and every listed file would cost a FILES row, a link check and a read. So a listing keeps the first 2,000 and counts
// the rest (`+n more untracked`); a diff reads at most 50 new files to count their lines, 8 at a time, checks only
// those for links out of the project, never reads a file over 1 MB, and counts a file with a NUL byte (binary) as 0.
const UNTRACKED_MAX = 2_000
export const COUNT_BYTES_MAX = 1_048_576 // a file larger than this is never read whole: not counted, not snapshotted
const RECOUNT_MAX = 50 // the most new files one diff reads to count their lines; the rest are listed without a count
const AT_ONCE = 8 // link checks and reads in flight at once
const COUNTS_MAX = 5_000 // new files whose counts are kept between diffs

/** A new file's lines as last read, with the size and modified time it had then: unchanged, it is not read again. */
type Count = { size: number; mtimeMs: number; lines: number }
const counts = new Map<string, Count>()
/** The last listing of new files: the paths it kept and how many it left out. An Edit reuses it: it adds no file. */
let listed: { paths: string[]; more: number | 'many' } | undefined

/**
 * The records of `git diff --numstat -z`: `added TAB removed TAB path NUL`, each path as it is (no quotes, no escapes);
 * a rename's path field is empty and its old and new paths follow, each ended by NUL. A binary file's `-` counts as 0.
 */
function numstat(text: string): Counted[] {
  const fields = text.split('\0')
  const files: Counted[] = []

  for (let i = 0; i < fields.length; i++) {
    const [added, removed, ...rest] = (fields[i] ?? '').split('\t')
    let path = rest.join('\t')

    if (rest.length > 0 && path.length === 0) {
      i += 2 // a rename: the new path is the second field after it
      path = fields[i] ?? ''
    }

    if (path.length > 0) files.push({ path, added: Number(added) || 0, removed: Number(removed) || 0, isUntracked: false })
  }

  return files
}

/**
 * A text's lines; 0 for an empty text or one with a NUL byte (a binary file).
 * @param text the file's content
 * @returns its lines
 */
export function linesOf(text: string): number {
  if (text.length === 0 || text.includes('\0')) return 0

  // `(?<!\n)` starts the match only where a run of newlines starts, so a long run that does not end the text fails once.
  return text.replace(/(?<!\n)\n+$/, '').split('\n').length
}

/**
 * The new files a listing keeps: the first 2,000 under the session's folder, from git's `-z` output, and how many it
 * leaves out (`many` when git's output was cut, so the total is not known).
 * @param stdout `git ls-files --others -z`'s output
 * @param prefix the session's folder from the root
 * @param isCut whether the output was cut short
 * @returns the paths and the count left out
 */
export function untrackedIn(stdout: string, prefix: string, isCut: boolean): { paths: string[]; more: number | 'many' } {
  const paths: string[] = []
  let more = 0

  for (let from = 0, end = stdout.indexOf('\0'); end >= 0; from = end + 1, end = stdout.indexOf('\0', from)) {
    const path = stdout.slice(from, end)

    if (path.length === 0 || !path.startsWith(prefix)) continue
    if (paths.length < UNTRACKED_MAX) paths.push(path)
    else more++
  }

  return { paths, more: isCut ? 'many' : more }
}

/**
 * Runs `run` on each path, at most `n` at once.
 * @param paths the paths
 * @param n how many at once
 * @param run what to do with one
 * @returns each path with its result
 */
async function atMost<R>(paths: readonly string[], n: number, run: (path: string) => Promise<R>): Promise<Map<string, R>> {
  const out = new Map<string, R>()
  let next = 0
  // Each worker takes the next path when its last one is done.
  const worker = async (): Promise<void> => {
    const path = paths[next++]

    if (path === undefined) return
    out.set(path, await run(path))

    return worker()
  }

  await Promise.all(Array.from({ length: Math.min(n, paths.length) }, worker))

  return out
}

/**
 * A new file's lines, read only when its size and time moved since it was last counted, never past 1 MB, and never
 * through a link out of the project (SEC-T3).
 * @param $ the engine interface
 * @param tree the work tree
 * @param path the file, from the root
 * @param caseless whether the disk ignores case
 * @returns its lines, or 0 when it is not counted
 */
async function countOf($: EngineInterface, tree: Tree, path: string, caseless: boolean): Promise<number> {
  try {
    if (await landsOutside($, path.slice(tree.prefix.length), tree.here, caseless)) return 0

    const file = `${tree.root.replace(/\/$/, '')}/${path}`
    const { size, mtimeMs } = await $.fs.stat(file)
    const had = counts.get(path)

    if (had !== undefined && had.size === size && had.mtimeMs === mtimeMs) return had.lines

    const lines = size > COUNT_BYTES_MAX ? 0 : linesOf(await $.fs.read(file))
    remember(counts, path, { size, mtimeMs, lines }, COUNTS_MAX)

    return lines
  } catch {
    return 0 // a file that cannot be read (locked, gone) keeps its row without a count
  }
}

/**
 * The work tree's diff against HEAD now, with its new files: listed again, or for a call that adds no file (an Edit),
 * the last listing's.
 * @param $ the engine interface
 * @param cwd the session's folder
 * @param isRelisted whether to list the new files again
 * @returns its root and files, or undefined where there is no Git work tree to read
 */
async function diffNow($: EngineInterface, cwd: string | undefined, isRelisted = true): Promise<Diff | undefined> {
  if (cwd === undefined || copy === null) return undefined

  try {
    const caseless = await ignoresCase($)

    if (copy === undefined) {
      const top = await git($, ['rev-parse', '--show-toplevel'], cwd)

      if (top.exitCode === 0 && top.stdout.trim().length > 0) {
        // Git names the root with every link resolved (macOS `/tmp`, a Windows junction), where the session's folder
        // may keep its link. Where that folder ends with Git's path down to it, and the folder less that path lands
        // at Git's root (a link to the root, or above it), the root is spelled from the folder. Else (a link below
        // the root, or one named as its target: `~/app` to `/repo/app`) the folder's real path stands for it, beside
        // Git's root, and the two must agree.
        const at = await git($, ['rev-parse', '--show-prefix'], cwd)

        if (at.exitCode !== 0) throw new Error(at.stderr.trim())

        const prefix = at.stdout.trim()
        const down = prefix.replace(/\/+$/, '')
        const gitRoot = slashed(top.stdout.trim())
        const here = slashed(cwd)
        const isBelow = down.length === 0 || compared(here, caseless).endsWith(`/${compared(down, caseless)}`)
        const derived = isBelow ? here.slice(0, here.length - (down.length === 0 ? 0 : down.length + 1)) : undefined

        if (derived !== undefined && isSame(await realPath($, asFolder(derived)), gitRoot, caseless)) {
          copy = { root: asFolder(derived), here: asFolder(here), prefix }
        } else {
          const real = await realPath($, cwd)
          const wanted = down.length === 0 ? gitRoot : `${gitRoot}/${down}`

          if (real === undefined || real === null) throw new Error(`cannot resolve the session's folder ${cwd}`)
          if (!isSame(real, wanted, caseless)) throw new Error(`the session's folder ${real} is not ${down} under Git's root ${gitRoot}`)

          copy = { root: asFolder(gitRoot), here: asFolder(wanted), prefix }
        }
      } else copy = null
    }

    if (copy === null) return undefined

    const tree = copy
    const { root, here, prefix } = tree
    // No commit yet (asked again until there is one): nothing to diff against, so no tracked rows, and the index's
    // files count as new beside the untracked ones.
    const hasHead = (await git($, ['rev-parse', '--verify', '--quiet', 'HEAD'], root)).exitCode === 0
    const tracked = hasHead ? await git($, NUMSTAT_ARGS, root) : { exitCode: 0, stdout: '', stderr: '' }

    if (tracked.exitCode !== 0) throw new Error(tracked.stderr.trim())

    if (isRelisted || listed === undefined) {
      const others = await git($, ['ls-files', ...(hasHead ? [] : ['--cached']), '--others', '--exclude-standard', '-z'], root)

      if (others.exitCode !== 0) throw new Error(others.stderr.trim())

      // Git lists the whole work tree's new files: only the session's folder's are kept (a session in a repo's
      // subfolder, a dotfiles repo at the home folder).
      listed = untrackedIn(others.stdout, prefix, others.isStdoutTruncated)
    }

    const { paths, more } = listed
    // The files to count: every one while there are few (an append to one counts), else the ones not counted yet.
    const toCount = new Set((paths.length <= RECOUNT_MAX ? paths : paths.filter(p => !counts.has(p))).slice(0, RECOUNT_MAX))
    const counted = await atMost([...toCount], AT_ONCE, async path => countOf($, tree, path, caseless))
    const untracked = paths.map(path => ({ path, added: counted.get(path) ?? counts.get(path)?.lines ?? 0, removed: 0, isUntracked: true }))

    return { root, here, prefix, files: [...numstat(tracked.stdout), ...untracked], more }
  } catch (error: unknown) {
    copy = null
    $.ui.log(`cockpit: git work tree unreadable, [ FILES ] falls back to command targets: ${String(error)}`, noticeSink())

    return undefined
  }
}

/**
 * What a shell step changed on disk: the working copy's movement since the last diff and its targets outside the
 * project, else the command's targets.
 * @param $ the engine interface
 * @param command the shell command
 * @param cwd the session's folder
 * @returns how it changes the files list, applied when the list is written
 */
async function shellFiles(
  $: EngineInterface,
  command: string,
  cwd: string | undefined,
  isAgent: boolean
): Promise<{ apply: (files: readonly FileChange[]) => FileChange[]; more: number | 'many' | undefined }> {
  const before = lastDiff
  const now = await diffNow($, cwd)
  lastDiff = now?.files
  // The new files past the listing, since the turn's start: FILES counts them in one row.
  const was = startDiff?.more ?? 0
  const more = now === undefined ? undefined : now.more === 'many' || was === 'many' ? now.more : Math.max(0, now.more - was)

  // shortcut: a shell step is credited with every change since the last diff, so an agent's shell running beside the
  // main loop's may take the other's `◇` mark. The counts stay right: calls are noted one at a time (`noteWork`).
  return now !== undefined && before !== undefined
    ? { apply: files => filesFromCommand(filesFromDiff(files, before, now.files, now.root, now.here, isAgent), command, cwd, isAgent, true), more }
    : { apply: files => filesFromCommand(files, command, cwd, isAgent), more }
}

// A shell step in another Git work tree (another worktree of the repo, a sibling project) changes files the session's
// diff never sees. Where the command names that folder (`cd <dir> && …`, `git -C <dir> …`), its tree's diff is read
// before and after the step, and the files that moved are rows, outside: no counts, never read (8.5).
/** Each other work tree a shell step named: its diff (paths from its root, new files with no count) at its last read. */
let elsewhere = new Map<string, Counted[]>()

/**
 * The folder outside the session's a shell command names to work in, absolute: its `cd` prefix, else git's `-C`.
 * One inside the session's folder (`cd hooks && …`) is the session's own diff's, and is not asked about.
 */
function namedDir(command: string, cwd: string, isCaseless: boolean): string | undefined {
  const named = stripCd(command).dir ?? /\bgit\s+-C\s+("[^"]+"|'[^']+'|\S+)/.exec(command)?.[1]?.replace(/^["']|["']$/g, '')

  // shortcut: a `~` folder is not expanded, so it is not followed; upgrade if sessions are seen to work through one.
  if (named === undefined || named.length === 0 || named.startsWith('~')) return undefined

  const isAbsolute = /^(?:[A-Za-z]:)?[\\/]/.test(named)
  const here = compared(cwd, isCaseless)
  const there = compared(named, isCaseless)

  if (isAbsolute ? there === here || there.startsWith(`${here}/`) : !/^\.\.(?:\/|$)/.test(there)) return undefined

  return isAbsolute ? slashed(named) : `${slashed(cwd)}/${slashed(named)}`
}

// A repository's config names programs git runs: a clean filter on any diff, which no flag turns off. So git runs in a
// folder outside the project only once the person let a command that named it run, or where it is another worktree of
// the project (its config is the project's). Until then FILES has the command's own targets (SECURITY.md, T2).
/** The folders outside the project a shell command named and was let run in, with their Git roots. */
const allowed: string[] = []

/** Whether `path` is `folder` or inside it, case compared as the disk compares it. */
const isUnder = (path: string, folder: string, isCaseless: boolean): boolean =>
  compared(path, isCaseless) === compared(folder, isCaseless) || compared(path, isCaseless).startsWith(`${compared(folder, isCaseless)}/`)

/**
 * The project's worktrees, as Git in the session's work tree lists them.
 * @param $ the engine interface
 * @returns their folders; none where the session is in no work tree, or Git cannot list them
 */
async function projectTrees($: EngineInterface): Promise<string[]> {
  if (copy === undefined || copy === null) return []

  const trees = await git($, ['worktree', 'list', '--porcelain', '-z'], copy.root)

  return trees.exitCode === 0 ? trees.stdout.split('\0').flatMap(l => (l.startsWith('worktree ') ? [slashed(l.slice('worktree '.length))] : [])) : []
}

/**
 * Another Git work tree's diff against its HEAD, when a shell command names a folder in one: its root and files, the
 * new ones listed with no count (nothing outside the project is read).
 * @param $ the engine interface
 * @param command the shell command
 * @param cwd the session's folder
 * @param hasRun whether the command was let run: before, git runs only where `allowed` or `projectTrees` say
 * @returns the tree's root and diff, or undefined where the command names none, names the session's own, or names a
 *   folder git may not run in yet
 */
async function otherTree(
  $: EngineInterface,
  command: string,
  cwd: string | undefined,
  hasRun: boolean
): Promise<{ root: string; files: Counted[] } | undefined> {
  if (cwd === undefined) return undefined

  const isCaseless = await ignoresCase($)
  const dir = namedDir(command, cwd, isCaseless)

  if (dir === undefined) return undefined

  const allow = (folder: string): void => {
    if (!allowed.some(a => isUnder(folder, a, isCaseless))) allowed.push(folder)
  }

  try {
    if (hasRun) allow(dir)
    else if (!allowed.some(a => isUnder(dir, a, isCaseless)) && !(await projectTrees($)).some(t => isUnder(dir, t, isCaseless))) return undefined

    const top = await git($, ['rev-parse', '--show-toplevel'], dir)

    if (top.exitCode !== 0 || top.stdout.trim().length === 0) return undefined

    const root = asFolder(slashed(top.stdout.trim()))

    // git in a folder reads its root's config: a command let run in the one lets git run in the other.
    if (hasRun) allow(root)
    if (copy !== undefined && copy !== null && isSame(root, copy.root, isCaseless)) return undefined

    const tracked = await git($, NUMSTAT_ARGS, root)
    const others = await git($, ['ls-files', '--others', '--exclude-standard', '-z'], root)

    if (tracked.exitCode !== 0 || others.exitCode !== 0) return undefined

    const untracked = untrackedIn(others.stdout, '', others.isStdoutTruncated).paths.map(path => ({ path, added: 0, removed: 0, isUntracked: true }))

    return { root, files: [...numstat(tracked.stdout), ...untracked] }
  } catch (error: unknown) {
    $.ui.log(`cockpit: another work tree's diff unreadable: ${String(error)}`, { to: 'debug' })

    return undefined
  }
}

/**
 * A shell call is about to run, ahead of its permission check: a work tree it names other than the session's has its
 * diff read, so the files the call changes there are seen when it ends; only where git may run already (`otherTree`).
 * @param $ the engine interface
 * @param tool the call's tool
 * @param input the call's input
 * @param cwd the session's folder
 */
export async function noteShellStart($: EngineInterface, tool: string, input: unknown, cwd: string | undefined): Promise<void> {
  if (tool !== 'Bash' && tool !== 'PowerShell') return

  // In line with the calls being noted: a call that ended before this one started has its diff there read first.
  const run = noting.then(async () => {
    const tree = await otherTree($, commandOf(input), cwd, false)

    if (tree !== undefined) elsewhere.set(tree.root, tree.files)

    return undefined
  })
  noting = run.catch(() => undefined)

  return run
}

/** A shell call's command, '' where it has none. */
const commandOf = (input: unknown): string =>
  typeof input === 'object' && input !== null && 'command' in input && typeof input.command === 'string' ? input.command : ''

/**
 * What a shell step the person let run changed in another work tree it names: the files whose counts moved since its
 * diff was last read, as rows outside the project, with no counts (8.5).
 * @param $ the engine interface
 * @param command the shell command
 * @param cwd the session's folder
 * @param isAgent whether an agent's step changed them
 * @returns how it changes the files list, or undefined where the command names no other tree
 */
async function elsewhereFiles(
  $: EngineInterface,
  command: string,
  cwd: string | undefined,
  isAgent: boolean
): Promise<((files: readonly FileChange[]) => FileChange[]) | undefined> {
  const tree = await otherTree($, command, cwd, true)
  const before = tree === undefined ? undefined : elsewhere.get(tree.root)

  if (tree === undefined || before === undefined) return undefined

  elsewhere.set(tree.root, tree.files)

  return files => filesFromDiff(files, before, tree.files, tree.root, cwd, isAgent).map(f => (isOffProject(f.path) ? { ...f, adds: 0, dels: 0 } : f))
}

/** Each page's place in the order its fetch started this turn (8.7), by `sameUrl`: fetches in parallel end out of order. */
let fetchOrder = new Map<string, number>()

/**
 * A call is about to run: a fetch takes its place in the turn's fetch order.
 * @param tool the call's tool
 * @param input the call's input
 */
export function noteFetchStart(tool: string, input: unknown): void {
  const url = tool === 'WebFetch' && typeof input === 'object' && input !== null && 'url' in input && typeof input.url === 'string' ? input.url : undefined

  if (url !== undefined && !fetchOrder.has(sameUrl(url))) fetchOrder.set(sameUrl(url), fetchOrder.size)
}

/** The pages in the order their fetches started; one with no start seen (a resume) keeps its place after them. */
const inFetchOrder = (pages: readonly SourcePage[]): SourcePage[] =>
  pages.toSorted((a, b) => (fetchOrder.get(sameUrl(a.url)) ?? Infinity) - (fetchOrder.get(sameUrl(b.url)) ?? Infinity))

/**
 * A typed turn starts: its files, pages and citations start empty; the to-do list stays unless every item was done.
 * The working copy's diff now is where the turn's own changes are counted from.
 * @param $ the engine interface
 * @param cwd the session's folder
 */
export async function startWork($: EngineInterface, cwd?: string): Promise<void> {
  lastCwd = cwd ?? lastCwd
  fetchOrder = new Map()
  elsewhere = new Map()
  // FILES says it is reading while the work tree's diff is worked out; the pane draws meanwhile.
  await update($, work, w => {
    const todo = startTodo({ items: w.todo, isRevised: w.isRevised })

    return { ...EMPTY, todo: todo.items, isRevised: todo.isRevised, isReading: true as const }
  })
  startDiff = await diffNow($, cwd)
  startPaths = new Set(startDiff?.files.map(f => f.path))
  lastDiff = startDiff?.files
  await update($, work, w => ({ ...w, isReading: undefined }))
}

/**
 * A main-loop call ended: what it adds to the turn's to-dos and files (when it succeeded) and pages (a failed fetch
 * too, with its status).
 * @param $ the engine interface
 * @param tool the call's tool
 * @param input the call's input
 * @param outcome what the call came back with
 * @param cwd the session's folder, for paths from the project root
 * @param isAgent whether the call was an agent's own: its files and pages are marked `◇`, and its to-dos are its own
 * @param onChanged told the files a shell step changed (13.1: they fix an earlier failed edit of them), before the
 *   call counts as noted, so a turn's end sees it
 */
export async function noteWork(
  $: EngineInterface,
  tool: string,
  input: unknown,
  outcome: Outcome,
  cwd: string | undefined,
  isAgent = false,
  onChanged?: (paths: string[]) => Promise<void>
): Promise<void> {
  // One call at a time: each reads the work tree's last diff and moves it on, and agents' calls end beside the main
  // loop's. Two at once would both count the change between the last diff and the first of theirs.
  const run = noting
    .then(async () => noteWorkNow($, tool, input, outcome, cwd, isAgent))
    .then(async changed => (changed.length > 0 ? onChanged?.(changed) : undefined))
  noting = run.catch(() => undefined) // a call that fails is the caller's to log; the next one still runs

  return run
}

/** The calls being noted, in the order they ended. */
let noting: Promise<void> = Promise.resolve()

/**
 * Waits for every call that has ended to be noted: a turn's end counts them all.
 * @returns once they are
 */
export async function workSettled(): Promise<void> {
  await noting
}

/** `noteWork`'s body, run one call at a time; the files a shell step changed, as [ FILES ] shows them. */
async function noteWorkNow($: EngineInterface, tool: string, input: unknown, outcome: Outcome, cwd: string | undefined, isAgent: boolean): Promise<string[]> {
  lastCwd = cwd ?? lastCwd
  const isOk = outcome.isError !== true && outcome.deny === undefined
  const isShell = tool === 'Bash' || tool === 'PowerShell'
  const command = commandOf(input)
  // A shell step that failed may still have written: its diff counts. Its own `rm` targets come last, so `del` stands.
  const shell = isShell && outcome.deny === undefined ? await shellFiles($, command, cwd, isAgent) : undefined
  // A command the person refused at the dialog comes back an error that says so (DENIED), not a deny: it never ran.
  const hasRun = outcome.deny === undefined && !(outcome.isError === true && DENIED.test(outcome.text ?? ''))
  const other = isShell && hasRun ? await elsewhereFiles($, command, cwd, isAgent) : undefined

  // A Write may add a file; an Edit changes one that is there: the new files' listing is reused.
  if (isOk && EDITS.has(tool)) lastDiff = (await diffNow($, cwd, tool === 'Write'))?.files

  let changed: string[] = []

  await update($, work, w => {
    const todo = isOk && !isAgent ? noteTodo({ items: w.todo, isRevised: w.isRevised }, tool, input, outcome.result) : { items: w.todo, isRevised: w.isRevised }
    const here = shell === undefined ? w.files : shell.apply(w.files)
    const files = other === undefined ? here : other(here)
    const more = shell?.more === undefined ? {} : shell.more === 0 ? { moreUntracked: undefined } : { moreUntracked: shell.more }
    const was = new Map(w.files.map(f => [f.path, f]))

    // shortcut: a change that leaves a file's counts as they were (a line changed again) is not seen; the diff's
    // counts are all a shell step's change is known by.
    changed =
      shell === undefined
        ? []
        : files.filter(f => was.get(f.path)?.adds !== f.adds || was.get(f.path)?.dels !== f.dels || was.get(f.path)?.tag !== f.tag).map(f => f.path)

    return {
      ...w,
      todo: todo.items,
      isRevised: todo.isRevised,
      files: isOk ? noteFiles(files, tool, input, outcome.result, cwd, isAgent) : files,
      sources: outcome.deny === undefined ? inFetchOrder(noteSources(w.sources, tool, input, outcome, isAgent)) : w.sources,
      ...more
    }
  })

  return changed
}

/**
 * The answer's cited pages, in mark order: the marks `[ SOURCES ]` shows once the turn ends.
 * @param $ the engine interface
 * @param cited the pages, as the transcript numbers them
 */
export async function noteCited($: EngineInterface, cited: readonly { url: string; title: string }[]): Promise<void> {
  await update($, work, w => ({ ...w, cited: cited.map(c => ({ url: c.url, title: c.title })) }))
}

const DIFF_MAX = 400 // diff rows a file's diff view keeps

/**
 * One file's diff against HEAD as unified rows from its first `@@`, for a FILES row no Write or Edit patch covers (a
 * shell wrote it): `git diff HEAD -- <path>`, or a new file's content as `+` rows. Asked when the row is opened.
 * @param $ the engine interface
 * @param path the file, from the session's folder
 * @returns the rows; none where Git and the file give nothing
 */
export async function workDiff($: EngineInterface, path: string): Promise<string[]> {
  const cwd = lastCwd

  if (cwd === undefined) return []

  try {
    const diff = await runProgram($, ['git', ...diffArgs(path)], { cwd, env: { ...GIT_ENV } })
    const rows = diff.exitCode === 0 ? diff.stdout.split('\n') : []
    const from = rows.findIndex(r => r.startsWith('@@'))

    if (from >= 0) return rows.slice(from, from + DIFF_MAX).filter((r, i, all) => i < all.length - 1 || r.length > 0)

    const text = await $.fs.read(await diskPath($, path, cwd))
    const lines = text.replace(/\n$/, '').split('\n')

    return [`@@ -0,0 +1,${lines.length} @@`, ...lines.map(l => `+${l}`)].slice(0, DIFF_MAX)
  } catch (error: unknown) {
    // A diff that cannot be read is the debug log's, never the main screen's, Cockpit on or off.
    $.ui.log(`cockpit: no diff for ${path}: ${String(error)}`, { to: 'debug' })

    return []
  }
}

/**
 * A resumed session: the last kept turn's files and pages come back (its to-dos are the engine's to restore).
 * @param $ the engine interface
 * @param record the turn
 */
export async function restoreWork($: EngineInterface, record: TurnRecord): Promise<void> {
  await update($, work, w => (w.files.length > 0 || w.sources.length > 0 ? w : { ...w, files: record.files, sources: record.sources, cited: record.cited }))
}

/**
 * The turn's work; read while drawing, so the drawing follows it.
 * @param $ the engine interface
 * @returns the work
 */
export async function readWork($: EngineInterface): Promise<TurnWork> {
  return read($, work)
}
