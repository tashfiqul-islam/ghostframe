// A finished step's result and mark (spec E.12, E.39): a failure's reason, a shell command's summary, a tool's record.
import type { StepMark } from '../../../types'
import { DENIED, mcpName } from '../../shared/calls/describe'
import { firstErrorLine, resultOf } from '../../shared/calls/results'
import { isShipCommand, parseShip, shellText } from '../../shared/calls/ships'
import { parseTests } from '../../shared/calls/tests'
import { RESULT_CELLS } from '../../shared/look/words'
import { widthOf } from '../../shared/look/width'
import { command, firstLine, int, isShell, rec } from './kinds'
import type { Outcome } from './log'

// Also the engine's answer to the model for a call Esc cut (Claude Code 2.1.332): `The user doesn't want to take this
// action right now. STOP what you are doing…`, which never says `interrupted`.
// shortcut: matched on the engine's wording, as DENIED is; upgrade to the call's abort signal if the wording changes.
const INTERRUPTED = /\binterrupted\b|doesn't want to take this action right now/i
// A test run that ended before any test ran because its runner could not load the file's imports: the wrong runner
// for it (`bun test` on a file that needs `claude plugin test`), seen live as `Cannot find module 'claude-code/testing'`.
const NO_MODULE = /\bCannot find (?:module|package) ['"][^'"]+['"]/

/** The result of a test run that never reached a test (13.1): a failed step, never a red check. */
export const NOT_LOADED = 'did not load'

const lastLine = (t: string) =>
  t
    .split('\n')
    .findLast(l => l.trim().length > 0)
    ?.trim() ?? ''

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

// A check that passes by printing nothing (formatters, linters, type checkers): its silence reads `clean`.
const CHECK_CMD =
  /(?:^|[\s/])(?:oxlint|eslint|biome|prettier|oxfmt|ruff|black|gofmt|rustfmt|clippy|tsc|mypy|shellcheck|actionlint|zizmor|lint|fmt|format|typecheck)\b/
// `git` and its global options (`-C dir`, `-c k=v`, `--no-pager`) before the subcommand.
const gitSub = (sub: string) => new RegExp(String.raw`^git(?:\s+-[Cc]\s+\S+|\s+--[\w-]+(?:=\S+)?)*\s+${sub}\b`)
const GIT_STATUS = gitSub('status')
const GIT_DIFF = gitSub('diff')

/** `git status`, long or short: `clean`, `N changed`, `N untracked`, or both. */
function gitStatus(text: string): string {
  const lines = text.split('\n')
  const short = lines.filter(l => /^[ MADRCU?!]{2} \S/.test(l))
  let changed = short.filter(l => !l.startsWith('??')).length
  let untracked = short.length - changed

  if (short.length === 0) {
    const at = lines.findIndex(l => l.startsWith('Untracked files:'))
    const listed = (from: number, to: number) => lines.slice(from, to).filter(l => l.startsWith('\t')).length

    changed = listed(0, at < 0 ? lines.length : at)
    untracked = at < 0 ? 0 : listed(at, lines.length)
  }

  // Both at once must fit the 16-cell result: untracked files are new files.
  if (changed > 0 && untracked > 0) return `${changed} changed +${untracked} new`
  if (changed > 0) return `${changed} changed`

  return untracked > 0 ? `${untracked} untracked` : 'clean'
}

/** `git diff`: `+a −d` from a `--stat` summary or the patch; `no changes` when empty. */
function gitDiff(text: string): string {
  const added = /(\d+) insertions?\(\+\)/.exec(text)?.[1]
  const removed = /(\d+) deletions?\(-\)/.exec(text)?.[1]
  const isStat = added !== undefined || removed !== undefined
  const lines = text.split('\n')
  const adds = isStat ? Number(added ?? 0) : lines.filter(l => l.startsWith('+') && !l.startsWith('+++')).length
  const dels = isStat ? Number(removed ?? 0) : lines.filter(l => l.startsWith('-') && !l.startsWith('---')).length

  return adds + dels === 0 ? 'no changes' : [...(adds > 0 ? [`+${adds}`] : []), ...(dels > 0 ? [`−${dels}`] : [])].join(' ')
}

/** `ls`: `N items` (not `total n`, `.` or `..`), or `empty`. */
function listing(text: string): string {
  const items = text.split('\n').filter(l => l.trim().length > 0 && !/^total \d+$/.test(l.trim()) && !/(?:^|\s)\.\.?$/.test(l.trim()))

  return items.length === 0 ? 'empty' : plural(items.length, 'item')
}

/** A passing shell step's result: a short summary for common commands, else its last line of output. */
function shellSummary(cmd: string, text: string): string {
  if (GIT_STATUS.test(cmd)) return gitStatus(text)
  if (GIT_DIFF.test(cmd)) return gitDiff(text)
  if (/^ls\b/.test(cmd)) return listing(text)

  const line = lastLine(text)

  if (line.length === 0) return CHECK_CMD.test(cmd) ? 'clean' : 'no output'
  // Only a one-line output is its own result (13.6); more lines, with no rule of their own, say the command ran.
  if (text.split('\n').filter(l => l.trim().length > 0).length > 1) return 'done'

  // A result is a short word (5.7, 13.6): at most 14 cells, never raw output: not JSON, a path, a hash with its
  // subject (`d0cf00d chore: start`) or an exit code. Any other output says the command ran: `done`.
  const isWord = widthOf(line) <= RESULT_CELLS && !/^[[{"'<]|[/\\]|^[0-9a-f]{7,40}\s|^exit \d+$/i.test(line)

  return isWord ? line : 'done'
}

const tonesText = (tones: readonly { text: string }[] | undefined) => tones?.map(t => t.text).join(' ') ?? ''

/** An error's result and mark. */
function failure(kind: string, tool: string, outcome: Outcome): { result: string; mark: StepMark } {
  const said = outcome.deny ?? outcome.text ?? ''

  if (INTERRUPTED.test(said)) return { result: 'interrupted', mark: '' }
  if (outcome.deny !== undefined || DENIED.test(said)) return { result: 'denied', mark: '' }

  if (kind === 'test') {
    const c = parseTests(said)

    if (c !== undefined && c.failed > 0) return { result: `${c.failed} of ${c.passed + c.failed} fail`, mark: '✕' }
  }

  if (isShell(tool)) {
    const code = /exit code[:\s]+(\d+)/i.exec(said)?.[1]

    return { result: code === undefined ? 'failed' : `exit ${code}`, mark: '✕' }
  }

  if (kind === 'read' && /does not exist|not found|no such file/i.test(said)) return { result: 'not found', mark: '✕' }
  if (kind === 'edit' && /not found|no match/i.test(said)) return { result: 'no match', mark: '✕' }
  // The edit tools' own guards (13.6): the file was not read first, or it changed since.
  if (/has not been read yet/i.test(said)) return { result: 'not read', mark: '✕' }
  if (/modified since read/i.test(said)) return { result: 'file changed', mark: '✕' }
  if (/timed? ?out/i.test(said)) return { result: 'timed out', mark: '✕' }

  // At most 14 cells (13.6): a longer line is no result, so the step just failed.
  const line = firstErrorLine(said)

  return { result: line.length > 0 && widthOf(line) <= RESULT_CELLS ? line : 'failed', mark: '✕' }
}

/** A finished call's result and mark; `fixes` says a failed step with the same key is still open. */
export function outcomeOf(kind: string, tool: string, input: unknown, outcome: Outcome, fixes: boolean): { result: string; mark: StepMark } {
  if (outcome.isCut === true) return { result: 'interrupted', mark: '' }

  const output = `${outcome.text ?? ''}\n${shellText(outcome.result)}`

  if (kind === 'test' && outcome.deny === undefined && parseTests(output)?.passed === 0 && NO_MODULE.test(output)) return { result: NOT_LOADED, mark: '✕' }

  // A test piped into a search exits as the search did (13.1): its runner's summary, when the output kept it, decides.
  const passed = kind === 'test' && outcome.isError === true && outcome.deny === undefined ? parseTests(outcome.text ?? '') : undefined

  if (passed !== undefined && passed.failed === 0 && passed.passed > 0 && !INTERRUPTED.test(outcome.text ?? ''))
    return { result: `${passed.passed} pass`, mark: fixes ? '✓' : '' }
  if (outcome.isError === true || outcome.deny !== undefined) return failure(kind, tool, outcome)

  const out = outcome.result
  const cmd = command(input)
  // The whole command, every line: a commit in a joined command or after a here-string's first line is still one.
  const whole = typeof rec(input)['command'] === 'string' ? String(rec(input)['command']) : cmd
  const ship = isShell(tool) && isShipCommand(whole) ? parseShip('', whole, shellText(out)) : undefined
  const isShipped = outcome.commit !== undefined || ship?.commit !== undefined || ship?.push !== undefined || ship?.pr !== undefined

  if (kind === 'test') {
    const c = parseTests(shellText(out))

    // A passing run that then commits or pushes (`bun test && git commit`) is the commit: the receipt ends on it.
    if (c !== undefined && (c.failed > 0 || !isShipped))
      return c.failed > 0 ? { result: `${c.failed} of ${c.passed + c.failed} fail`, mark: '✕' } : { result: `${c.passed} pass`, mark: fixes ? '✓' : '' }
  }

  if (isShell(tool)) {
    if (outcome.commit !== undefined && ship?.commit === undefined && ship?.push === undefined && ship?.pr === undefined)
      return { result: outcome.commit.sha, mark: '±' }

    if (ship?.pr !== undefined) return { result: `PR #${ship.pr.n}`, mark: '↗' }
    if (ship?.push !== undefined) return { result: ship.push.to, mark: '↗' }
    if (ship?.commit !== undefined) return { result: ship.commit.sha, mark: '±' }

    return { result: shellSummary(cmd, shellText(out)), mark: fixes ? '✓' : '' }
  }

  switch (tool) {
    case 'WebFetch': {
      const r = rec(out)
      const code = int(r['code'])
      const bytes = int(r['bytes'])
      const size = bytes === undefined ? '' : ` · ${Math.max(1, Math.round(bytes / 1_000))} kB`

      return code === undefined ? { result: '', mark: '' } : { result: `${code}${size}`, mark: code >= 400 ? '✕' : '' }
    }
    case 'Skill':
      return { result: 'loaded', mark: '' }
    case 'TodoWrite': {
      const listed: unknown = rec(input)['todos']
      const todos: readonly unknown[] = Array.isArray(listed) ? listed : []

      return { result: `${todos.filter(t => rec(t)['status'] === 'completed').length} of ${todos.length}`, mark: '' }
    }
    case 'AskUserQuestion':
      return { result: tonesText(resultOf(tool, out)).replace(/^❯ /, ''), mark: '' }
    default: {
      const said = tonesText(resultOf(tool, out))

      return { result: said || (mcpName(tool) === undefined ? '' : firstLine(outcome.text ?? '')), mark: '' }
    }
  }
}
