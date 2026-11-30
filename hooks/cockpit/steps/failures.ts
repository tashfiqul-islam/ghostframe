// What counts as a failure (spec 13.1): the failure key (program · subcommand · target), negative answers, and when a
// later step fixes a failure. Pure: the step log reads these at every settle.
import { TEST_CMD } from '../../shared/calls/describe'
import { parseTests } from '../../shared/calls/tests'
import { stripCd } from '../../shared/look/command'
import { showPath } from '../../shared/look/paths'

/** A failure's key (13.1): the program, its subcommand and its target, each '' when it has none. */
export type FailureKey = { program: string; sub: string; target: string }

// The tools whose first argument that is not a flag is a subcommand (13.1).
const WITH_SUBCOMMANDS = new Set(['bun', 'npm', 'pnpm', 'yarn', 'git', 'gh', 'cargo', 'go', 'docker', 'kubectl'])
// The kinds whose error is a failure (13.1); a fetch or a search never is (amendment 6). the first spec's `notebook` is an edit.
const FAILURE_KINDS = new Set(['test', 'shell', 'edit', 'write', 'agent', 'notebook'])

/** Whether a step of this kind can fail (13.1). */
export const canFail = (kind: string): boolean => FAILURE_KINDS.has(kind)

/** A command's words, quotes respected and removed. */
const wordsOf = (cmd: string) => (cmd.match(/(?:"[^"]*"|'[^']*'|[^\s"'])+/g) ?? []).map(w => w.replace(/^["']|["']$/g, ''))

const isFlag = (w: string) => w.startsWith('-')
const isAssignment = (w: string) => /^[A-Za-z_][A-Za-z0-9_]*=/.test(w)
// A path: it has a separator or a dot, or names the home folder.
const isPathLike = (w: string) => /[/\\]/.test(w) || /\.[A-Za-z0-9]+$/.test(w) || w.startsWith('~')
// Where a command's words end: the next command after `&&`, `||`, `;` or a pipe is another step's business; one
// inside quotes or brackets (`grep -E "a|b"`) joins nothing.
const firstCommand = (cmd: string) => statementsOf(cmd)[0] ?? cmd
// A PowerShell assignment's left side (`$t = `, `$env:LANG = `), stripped like `VAR=value` (section 14).
const PS_ASSIGNMENT = /^\s*\$[A-Za-z_][\w:]*\s*[+-]?=\s*/
// A redirection: `>`, `>>`, `2>`, `*>`, `2>&1`; on its own, the word after it is what it writes to.
const REDIRECT = /^[0-9*]?>>?/
const isBareRedirect = (w: string) => /^[0-9*]?>>?$/.test(w)
// A statement with no program to name (section 14): PowerShell's expressions, script blocks and loops; the shell's
// own loops and conditionals.
const PWSH_STATEMENT = /^(?:[[($@{'"0-9]|(?:foreach|for|while|do|if|switch|try|function)\b)/i
const BASH_STATEMENT = /^(?:[({]|(?:for|while|until|if|case|function)\b)/
// Options whose value is a folder, not a target: `git -C dir`, `bun run --cwd tools`, `npm --prefix web`.
const DIR_OPTION = /^-[Cc]$|^--(?:context|namespace|git-dir|work-tree|cwd|prefix)$/

/**
 * The command a wrapper runs (13.1): `timeout 600 bun test a` is a `bun test a`. A wrapper's own flags, `timeout`'s
 * duration, `nice`'s level and `env`'s assignments are not the command's; wrappers may nest (`nohup timeout 900 …`).
 * A wrapper word with nothing after it is the command itself.
 * @param words the command's words
 * @returns the words from the command the wrappers run
 */
function unwrapped(words: readonly string[]): readonly string[] {
  const head = (words[0] ?? '').replace(/^.*[/\\]/, '')
  let at = 1

  if (head === 'time' || head === 'nohup' || head === 'env' || head === 'nice') {
    // `env`'s assignments; `nice -n 10`, whose level follows its flag.
    const isOwn = (w: string) => isFlag(w) || (head === 'env' && isAssignment(w))

    while (at < words.length && isOwn(words[at] ?? '')) at += words[at] === '-n' ? 2 : 1
  } else if (head === 'timeout') {
    // `-k 5` and `-s KILL` take a value; then the duration.
    while (at < words.length && isFlag(words[at] ?? '')) at += /^-[ks]$/.test(words[at] ?? '') ? 2 : 1
    at++
  } else return words

  return at < words.length ? unwrapped(words.slice(at)) : words
}

/**
 * A command's statements, split at `;`, `&&`, `||` and `|` outside quotes, brackets, parentheses and braces, so a
 * `;` inside `$t.Replace("a; b", …)` or a script block is not a statement of its own.
 * @param cmd the command
 * @returns its statements, trimmed
 */
function statementsOf(cmd: string, isPipeASplit = true): string[] {
  const out: string[] = []
  let depth = 0
  let quote = ''
  let from = 0

  for (let i = 0; i < cmd.length; i++) {
    const ch = cmd[i] ?? ''
    const isPipe = ch === '|' && (isPipeASplit || cmd[i + 1] === '|')

    if (quote.length > 0) {
      if (ch === quote) quote = ''
    } else if (ch === '"' || ch === "'") quote = ch
    else if ('([{'.includes(ch)) depth++
    else if (')]}'.includes(ch)) depth = Math.max(0, depth - 1)
    else if (depth === 0 && (ch === ';' || isPipe || (ch === '&' && cmd[i + 1] === '&'))) {
      out.push(cmd.slice(from, i).trim())
      i += cmd[i + 1] === ch ? 1 : 0
      from = i + 1
    }
  }

  return [...out, cmd.slice(from).trim()].filter(s => s.length > 0)
}

/**
 * PowerShell's first command (section 14): its assignment's left side stripped (`$t = Get-Content …` runs
 * Get-Content) and its call operator (`& "C:\tools\x.exe" …` runs x). A leading assignment that runs no program
 * (`$env:LANG = "C"; bun test`) is PowerShell's `VAR=value`, so the next command keys.
 * @param cmd the command, its `cd` prefix stripped
 * @returns the command that keys, or undefined when no command runs a program
 */
// A test step keys on the statement that runs its tests (13.1): `sed -i … && bun test` is a `bun test`.
const testStatement = (statements: readonly string[]): string | undefined => statements.find(s => TEST_CMD.test(s.replace(PS_ASSIGNMENT, '').trim()))

function firstPwshCommand(cmd: string): string | undefined {
  for (const part of statementsOf(cmd)) {
    const assigned = part.replace(PS_ASSIGNMENT, '')
    const called = assigned.replace(/^\s*&\s+/, '')

    // What the call operator runs is a program, quoted path and all.
    if (called !== assigned || !PWSH_STATEMENT.test(called.trimStart())) return called
    if (!PS_ASSIGNMENT.test(part)) return undefined
  }

  return undefined
}

/** A command's words with its redirections and what they write to removed. */
function withoutRedirects(words: readonly string[]): string[] {
  return words.filter((w, i) => !REDIRECT.test(w) && !isBareRedirect(words[i - 1] ?? ''))
}

/**
 * A step's failure key (13.1).
 * @param kind the step's kind word
 * @param command the command a shell or test step ran, or '' for others
 * @param file the file an edit or a write changed, or ''
 * @param project the project root, for a project-relative target (13.2)
 * @param shell the shell that ran it: PowerShell's statements key on `pwsh`, the others' on `bash`
 * @returns the key
 */
export function failureKey(kind: string, command: string, file: string, project?: string, shell: 'pwsh' | 'bash' = 'bash'): FailureKey {
  if (kind === 'edit' || kind === 'write' || kind === 'notebook')
    return { program: kind === 'notebook' ? 'edit' : kind, sub: '', target: showPath(file, { project }) }

  // PowerShell's first command has already left out its statements; the shell's loops are found here.
  const bare = stripCd(command).command
  const tested = kind === 'test' ? testStatement(statementsOf(bare))?.replace(PS_ASSIGNMENT, '') : undefined
  const stated = tested ?? (shell === 'pwsh' ? firstPwshCommand(bare) : firstCommand(bare))

  if (stated === undefined || (shell === 'bash' && BASH_STATEMENT.test(stated.trimStart()))) return { program: shell, sub: '', target: '' }

  const words = unwrapped(withoutRedirects(wordsOf(stated)).filter((w, i, all) => !(isAssignment(w) && all.slice(0, i).every(isAssignment))))
  const programWord = words[0] ?? ''
  const program = programWord.replace(/^.*[/\\]/, '').replace(/\.(?:exe|cmd)$/i, '')
  // `git -C dir`, `git -c k=v`, `docker --context x`: a global option's value is not the subcommand.
  const rest = words.slice(1).filter((_, i, all) => !(i > 0 && DIR_OPTION.test(all[i - 1] ?? '')))
  // `claude plugin test [folder]`: its subcommand is two words, and `.` is the whole folder, as no folder is.
  const isPluginTest = program === 'claude' && rest[0] === 'plugin' && rest[1] === 'test'
  const subAt = isPluginTest ? 1 : WITH_SUBCOMMANDS.has(program) ? rest.findIndex(w => !isFlag(w)) : -1
  const sub = isPluginTest ? 'plugin test' : subAt < 0 ? '' : (rest[subAt] ?? '')
  const args = rest.slice(subAt + 1).filter(w => !isFlag(w) && !(isPluginTest && /^\.[/\\]?$/.test(w)))
  // A path is the target; a test with no path names its filter, its first argument (a flag's value is never a path).
  const found = args.find(isPathLike) ?? (kind === 'test' ? args[0] : undefined)

  return { program, sub, target: found === undefined ? '' : showPath(found, { project }) }
}

// A gate's script: the project's whole check or test run.
const GATE_SCRIPT = /^(?:check|test|verify)(?::[\w-]+)?$/

/**
 * Whether a shell command is a gate (13.1): a task runner running the project's whole check or test script (`mise run
 * check`, `bun run --cwd tools check`, `npm test`), or a wrapper task given one after `--` (`mise run ci:run -- check`).
 * Passing, it fixes every earlier failed check, whatever runner or form that one took.
 * @param command the command, or a step's subject
 * @returns whether it is
 */
export function isGateCommand(command: string): boolean {
  const stated = firstCommand(stripCd(command).command).replace(PS_ASSIGNMENT, '')
  const [program = '', ...rest] = unwrapped(withoutRedirects(wordsOf(stated)))
  // A flag's value is no script: `bun run --cwd tools check` runs `check`.
  const words = rest.filter((w, i) => !isFlag(w) && !(i > 0 && /^--?(?:cwd|prefix|filter|dir|C)$/.test(rest[i - 1] ?? '')))
  const [verb = '', script = '', ...more] = words

  // `mise run check`; a wrapper task's own script after `--`: `mise run ci:run -- check`.
  if (program === 'mise') return (verb === 'run' || verb === 'r') && [script, ...more].some(w => GATE_SCRIPT.test(w))
  // `bun run check`, `npm run test:unit`; `npm test` alone. `bun test <file>` is a test runner, never a gate.
  if (/^(?:bun|npm|pnpm|yarn)$/.test(program)) return (verb === 'run' && GATE_SCRIPT.test(script)) || (program !== 'bun' && verb === 'test' && script === '')

  return false
}

/**
 * Whether a shell step ran a gate that passed (13.1), wherever the gate sits in its chain: `oxfmt …; timeout 900 mise
 * run check > gate.log; echo exit $?; grep -E "pass$|fail$" gate.log`. The chain's exit says nothing of the gate (the
 * `echo` makes it 0), so the gate's own summary in the output decides: tests passed and none failing. With no summary
 * there is no verdict, and the step fixes nothing.
 * @param command the command as Claude ran it
 * @param output what it printed
 * @returns whether it did
 */
export function passesGate(command: string, output: string): boolean {
  if (!statementsOf(stripCd(command).command).some(isGateCommand)) return false

  const summary = parseTests(output)

  return summary !== undefined && summary.failed === 0 && summary.passed > 0
}

/** A key as the spec writes it (13.1): `bun · test · hooks/width`, `npm · audit ·`, `edit · · tests/width.test.tsx`. */
export const keyText = (k: FailureKey): string => `${k.program} ·${k.sub.length > 0 ? ` ${k.sub}` : ''} ·${k.target.length > 0 ? ` ${k.target}` : ''}`

/** A key read back from its text. */
export function keyOf(text: string): FailureKey {
  const m = /^(.*?) ·(?: (.*?))? ·(?: (.*))?$/.exec(text)

  return m === null ? { program: text, sub: '', target: '' } : { program: m[1] ?? '', sub: m[2] ?? '', target: m[3] ?? '' }
}

// A write of a file fixes a failed edit of it, and the other way round (section 14): both leave the file changed.
const family = (program: string) => (program === 'write' ? 'edit' : program)

/**
 * Whether a later success with key `later` fixes a failure with key `failed` (13.1): the same key, or a broader one,
 * the same program and subcommand with a target that is empty or contains the failed target.
 * @param later the passing step's key
 * @param failed the failed step's key
 * @returns whether it fixes it
 */
export function fixes(later: FailureKey, failed: FailureKey): boolean {
  if (family(later.program) !== family(failed.program) || later.sub !== failed.sub) return false
  if (later.target === failed.target || later.target.length === 0) return true

  return failed.target.startsWith(`${later.target.replace(/\/+$/, '')}/`)
}

// How the engine words a hook's refusal: `PreToolUse:PowerShell hook error: [<command it ran>]: <its message>`.
const HOOK_ERROR = /hook error: \[([^\]]*)\]:\s*([^\r\n]*)/

// The commands a pipeline ends in only to shape what it prints, not what the step did: PowerShell's formatting
// cmdlets, and a shell's `head`, `tail`, `tee`, `cat`, `less` and `more`.
const FORMATTER = /^(?:Out-String|Out-Null|Out-Host|Select-Object|Format-\w+|Tee-Object|head|tail|tee|cat|less|more)\b/i
// A redirection and the file it writes to: `2>&1`, `*> $env:TEMP\g.txt`, `> "out.txt"`.
const REDIRECTION = /\s+[0-9*]?>>?(?:&[0-9]|\s*(?:"[^"]*"|'[^']*'|[^\s;|&]+))/g

/**
 * A step's subject from its command (13.1, 13.4, 5.7): the statement its failure key comes from, without its `cd`
 * prefix, a PowerShell assignment's left side, its redirections, or the trailing pipes that only shape the output.
 * `bun test 2>&1 | Out-String` reads `bun test`; `bun run test 2>&1 | Select-Object -First 3 | Out-String; Test-Path
 * bun.lock` reads `bun run test`.
 * @param command the command as Claude ran it, its first line
 * @param shell the shell that ran it
 * @param isTest whether the step is a test, named after the statement that runs the tests
 * @param project the project folder, so a path argument reads as 13.2 shows it
 * @returns the subject
 */
export function subjectCommand(command: string, shell: 'pwsh' | 'bash', isTest: boolean = false, project?: string): string {
  const chain = statementsOf(stripCd(command).command, false)
  const isBare = (s: string) => PS_ASSIGNMENT.test(s) && PWSH_STATEMENT.test(s.replace(PS_ASSIGNMENT, '').trimStart())
  const statement = (isTest ? testStatement(chain) : undefined) ?? (shell === 'pwsh' ? chain.find(s => !isBare(s)) : undefined) ?? chain[0] ?? ''
  const pipeline = statementsOf(shell === 'pwsh' ? statement.replace(PS_ASSIGNMENT, '') : statement)

  while (pipeline.length > 1 && FORMATTER.test(pipeline.at(-1) ?? '')) pipeline.pop()

  return shownPaths(pipeline.join(' | ').replace(REDIRECTION, '').trim(), project)
}

// An absolute path argument, quoted or bare: a Windows drive's (`D:\…`) or Git Bash's (`/d/…`).
const PATH_ARG = /(["'])((?:[A-Za-z]:[\\/]|\/[a-z]\/)[^"']*)\1|(?<![\w-])((?:[A-Za-z]:[\\/]|\/[a-z]\/)[^\s;|&"']*)/g

/**
 * A subject's path arguments as 13.2 shows them, without PowerShell's `-LiteralPath`/`-Path` names before them and
 * the `-Confirm:$false` that only answers a prompt: `Remove-Item src/width.test.ts`.
 * @param subject the subject
 * @param project the project folder
 * @returns the subject as shown
 */
function shownPaths(subject: string, project: string | undefined): string {
  return subject
    .replace(/\s-(?:Literal)?Path\s+(?=\S)/gi, ' ')
    .replace(/\s-Confirm:\$(?:false|true)\b/gi, '')
    .replace(PATH_ARG, (_: string, _q: string | undefined, quoted: string | undefined, bare: string | undefined) => {
      const shown = showPath(quoted ?? bare ?? '', project === undefined ? {} : { project })

      return quoted !== undefined && /\s/.test(shown) ? `"${shown}"` : shown
    })
}

// A statement that commits: `git`, its global options (`-C dir`, `--git-dir=…`), then `commit`.
// Each word parses one way only (a bare `-C`, `-C` and its folder, or another option), so a long run of options
// that ends in no `commit` fails in linear time instead of trying every split (CodeQL js/redos).
const COMMIT =
  /^git((?:\s+(?:-C(?:\s+(?:"[^"]*"(?=\s)|'[^']*'(?=\s)|(?!"[^"]*"\s|'[^']*'\s|-[\w-]+(?:=\S+)?\s)\S+))?|-(?!C\s)[\w-]+(?:=\S+)?(?=\s)))*)\s+commit\b/

/**
 * Whether a command commits (7.10), and where: one of its statements (not a word inside an `echo`, not a
 * `--dry-run`) runs `git … commit`, in the folder its `cd` prefix or its `git -C` names.
 * @param command the whole command, every line of it
 * @returns the folder it commits in (undefined for the session's own), or undefined when it does not commit
 */
export function commitIn(command: string): { dir: string | undefined } | undefined {
  const { command: rest, dir } = stripCd(command)

  for (const statement of statementsOf(rest, false)) {
    const m = COMMIT.exec(statement.replace(PS_ASSIGNMENT, '').trim())

    if (m === null || /\s--dry-run\b/.test(statement)) continue

    const C = /-C\s+("[^"]*"|'[^']*'|\S+)/.exec(m[1] ?? '')?.[1]?.replace(/^["']|["']$/g, '')

    return { dir: C ?? dir }
  }

  return undefined
}

/**
 * A commit step's subject (7.10, 13.4): its commit statement, never the `git add` before it, with the message's first
 * line in place of a here-string: `git commit -m "fix: count cells"`.
 * @param command the whole command, every line of it
 * @returns the subject, or undefined when the command does not commit
 */
export function commitSubject(command: string): string | undefined {
  const { command: rest } = stripCd(command)

  for (const raw of statementsOf(rest, false)) {
    const statement = raw.replace(PS_ASSIGNMENT, '').trim()

    if (!COMMIT.test(statement) || /\s--dry-run\b/.test(statement)) continue

    const flag = /\s(-[a-z]*m)\s+(@'|@"|"([^"]*)"|'([^']*)'|(\S+))/.exec(statement)

    if (flag === null) return (statement.split('\n')[0] ?? '').replace(REDIRECTION, '').trim()

    const isHereString = flag[2] === "@'" || flag[2] === '@"'
    // A here-string's message is on the lines after its opener, wherever the statement split ends.
    const after = rest.slice(rest.indexOf(raw) + raw.indexOf(flag[0]) + flag[0].length)
    const said = isHereString ? (after.split('\n').find(l => l.trim() !== '') ?? '') : (flag[3] ?? flag[4] ?? flag[5] ?? '')

    return `${statement.slice(0, flag.index).trim()} ${flag[1]} "${said.split('\n')[0]?.trim() ?? ''}"`
  }

  return undefined
}

/**
 * A hook's refusal as the engine reports it (13.7): the script the hook ran (its file name) and the message it gave.
 * @param text the refusal's text
 * @returns the script and message, or undefined when the text is not a hook's
 */
export function hookWords(text: string): { script: string; message: string } | undefined {
  const m = HOOK_ERROR.exec(text)

  if (m === null) return undefined

  const words = wordsOf(m[1] ?? '')
  const file = words.findLast(w => /\.[A-Za-z0-9]+$/.test(w)) ?? words.at(-1) ?? ''

  return { script: file.replace(/^.*[/\\]/, ''), message: (m[2] ?? '').trim() }
}

/**
 * The statement of a joined command a permission rule matched (13.7): `rm -rf src` in `ls src && rm -rf src && ls`,
 * for a rule such as `Bash(rm -rf:*)`.
 * @param command the whole command
 * @param rule the rule, as the engine names it
 * @returns the statement, or undefined when the rule names no prefix or no statement starts with it
 */
export function ruledStatement(command: string, rule: string): string | undefined {
  const m = /^\w+\(([^:)]+)(?::\*)?\)$/.exec(rule.trim())
  const prefix = m?.[1]?.trim()

  if (prefix === undefined || prefix.length === 0) return undefined

  return statementsOf(stripCd(command).command).find(s => s === prefix || s.startsWith(`${prefix} `))
}

// The commands whose exit 1 is an answer, not an error (13.1): `no match` from a search, `differs` from a compare.
// PowerShell's cmdlets and aliases are matched without case.
const NO_MATCH = new Set(['grep', 'egrep', 'fgrep', 'rg', 'ag', 'ack', 'findstr', 'select-string', 'sls', 'where-object', '?', 'test', '['])
const DIFFERS = new Set(['diff', 'cmp'])

/**
 * A negative answer (13.1): a search or a compare that exited 1 with nothing on stderr means "no" or "differs". Its
 * step is `✓`, its result the word this returns. Exit 2 and up are these tools' errors. The command that answers is
 * the one whose exit the step reports: a pipeline's last stage (`cat a | grep x`, `Get-ChildItem | Where-Object …`),
 * a wrapper's command (`timeout 10 rg x`); a command joined after a search with `&&` or `;` answers for itself.
 * @param command the command, `cd` prefix and all
 * @param exit its exit code
 * @param stderr what it wrote to stderr, when that is known apart from stdout
 * @param shell the shell that ran it, so a PowerShell assignment's left side is not the command
 * @returns `no match`, `differs`, or undefined when the exit is an error
 */
export function negativeAnswer(
  command: string,
  exit: number | undefined,
  stderr?: string,
  shell: 'pwsh' | 'bash' = 'bash'
): 'no match' | 'differs' | undefined {
  if (exit !== 1 || (stderr !== undefined && stderr.trim().length > 0)) return undefined

  const chain = statementsOf(stripCd(command).command, false)
  const tail = chain.at(-1) ?? ''
  const last = shell === 'pwsh' ? tail.replace(PS_ASSIGNMENT, '') : tail
  const stage = statementsOf(last).at(-1) ?? ''
  const words = unwrapped(withoutRedirects(wordsOf(stage)).filter((w, i, all) => !(isAssignment(w) && all.slice(0, i).every(isAssignment))))
  const program = (words[0] ?? '')
    .replace(/^.*[/\\]/, '')
    .replace(/\.exe$/i, '')
    .toLowerCase()

  if (NO_MATCH.has(program) || (program === 'git' && words.includes('grep'))) return 'no match'
  if (DIFFERS.has(program)) return 'differs'
  if (program === 'git' && words.includes('diff') && (words.includes('--exit-code') || words.includes('--quiet'))) return 'differs'

  return undefined
}

// A shell step that rules on the work (13.1): a build, a lint, a type check, a format check, a test runner the test
// kind does not catch. Its words after any wrapper and runner (`npx`, `bunx`, `pnpm exec`); a script or task name
// may carry a `:suffix` (`lint:fix`, `typecheck:all`).
const SCRIPT = String.raw`(?:check|build|lint|typecheck|test|verify)(?::[\w-]+)?`
const CHECKS: readonly RegExp[] = [
  /^(?:tsc|eslint|oxlint|ruff|mypy|pyright|biome|actionlint|zizmor|make|gradle|gradlew|mvn|mvnw|invoke-pester)$/i,
  new RegExp(String.raw`^mise (?:run |r )?${SCRIPT}$`),
  new RegExp(String.raw`^(?:bun|npm|pnpm|yarn) (?:run )?${SCRIPT}$`),
  /^cargo (?:build|check|test|clippy)$/,
  /^go (?:build|test|vet)$/,
  /^dotnet (?:build|test)$/,
  /^deno (?:check|lint|test)$/
]
const RUNNER = /^(?:npx|bunx|uvx|pnpm exec|pnpm dlx|yarn dlx|bun x|uv run|poetry run|python3? -m)\s+/

/**
 * Whether a shell command is a check (13.1): its first statement, its `cd` prefix, wrappers and runner removed, is a
 * build, a lint, a type check or a test runner from the spec's list (`mise run check`, `bun run lint`, `npx tsc`,
 * `cargo clippy`, `prettier --check`). A check still failing at a turn's end makes the turn FAILED.
 * @param command the command, or a step's subject
 * @returns whether it is
 */
export function isCheckCommand(command: string): boolean {
  const stated = firstCommand(stripCd(command).command).replace(PS_ASSIGNMENT, '')
  const words = unwrapped(withoutRedirects(wordsOf(stated)).filter((w, i, all) => !(isAssignment(w) && all.slice(0, i).every(isAssignment))))
  const line = words
    .join(' ')
    .replace(RUNNER, '')
    .replace(/^\S*[/\\]/, '')
  const [program = '', ...rest] = line.split(' ')
  // Flags out, so `mvn -q verify` reads `mvn verify` and `mise run --quiet check` reads `mise run check`.
  const head = [program, ...rest.filter(w => !w.startsWith('-')).slice(0, 2)]

  if (/^prettier$/i.test(program)) return rest.includes('--check') || rest.includes('-c')

  return CHECKS.some(re => re.test(program) || re.test(head.slice(0, 2).join(' ')) || re.test(head.join(' ')))
}
