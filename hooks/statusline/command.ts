// `/ghostframe-statusline install | uninstall | status`: puts ghostframe's status line in the user settings, or takes
// it out. A plugin cannot ship a status line (Claude Code reads `statusLine` from settings files only), so this
// command writes it, and never silently: it shows the exact diff, asks, and writes no file before a yes; then it
// backs up settings.json and changes only the `statusLine` entry. Uninstall restores the entry that was there before.
// The script is prebuilt (the dist branch's statusline/statusline.js) and copied to <config>/ghostframe/, run by Bun
// or, without Bun, by Node 22.3 or newer; a personal script elsewhere is never touched.
import type { EngineInterface, Register } from 'claude-code'
import { noteOwnTime } from '../shared/budget'

import { isRecord } from '../shared/calls/fields'
import { entryOf, needsBash, planOf } from './settings'
import type { Runtime, StatusLineEntry } from './settings'

type On = Parameters<Register>[0]

/** The command's name: `/ghostframe-statusline` (a plugin may not take the built-in `/statusline`). */
export const COMMAND = 'ghostframe-statusline'

/** The part of a command path that marks the entry as ghostframe's own. */
const OURS = '/ghostframe/statusline.js'

type Paths = { config: string; settings: string; dir: string; script: string; previous: string }

// A transcript row holds one line, and the engine already labels it with the plugin's name: control characters become
// spaces (a newline drew as "�" live), and no text of ours starts with "ghostframe:".
// oxlint-disable-next-line no-control-regex -- control characters are what it removes
const CONTROL = /[\u0000-\u001f\u007f]+/g
const flat = (text: string): string => text.replaceAll(CONTROL, ' ').trim()

/**
 * Logs text to the transcript, one dim row per line: a diff keeps its `-` and `+` prefixes and its indent.
 * @param $ the engine interface
 * @param text the text, of any number of lines
 */
function say($: EngineInterface, text: string): void {
  for (const line of text.split(/\r?\n/)) {
    const notice = line.replaceAll('\t', '  ').replaceAll(CONTROL, ' ').trimEnd() || ' '

    $.ui.log(notice)
  }
}

/** Asks the person to approve a change; true to write it. */
export type Confirm = (question: string) => Promise<boolean>

/**
 * The engine's own question dialog: Write it or Cancel. Dismissed counts as Cancel.
 * @param $ the engine interface
 * @returns the confirm step
 */
export const askPerson =
  ($: EngineInterface): Confirm =>
  async question => {
    try {
      return (await $.ui.ask(question, ['Write it', 'Cancel'])) === 'Write it'
    } catch {
      return false
    }
  }

async function pathsOf($: EngineInterface): Promise<Paths> {
  const home = (await $.env.get('USERPROFILE')) ?? (await $.env.get('HOME'))
  const config = (await $.env.get('CLAUDE_CONFIG_DIR')) ?? (home === undefined ? undefined : `${home}/.claude`)

  if (config === undefined) throw new Error('neither CLAUDE_CONFIG_DIR, USERPROFILE nor HOME is set')

  const dir = `${config.replaceAll('\\', '/')}/ghostframe`

  return { config, settings: `${config}/settings.json`, dir, script: `${dir}/statusline.js`, previous: `${dir}/statusline-previous.json` }
}

// A statusLine entry as Claude Code takes it: a command entry with its command line.
const isEntry = (e: unknown): e is StatusLineEntry => isRecord(e) && e['type'] === 'command' && typeof e['command'] === 'string'

const isOurs = (e: unknown): boolean => isRecord(e) && typeof e['command'] === 'string' && e['command'].includes(OURS)

async function readSettings($: EngineInterface, p: Paths): Promise<string> {
  return (await $.fs.exists(p.settings)) ? await $.fs.read(p.settings) : '{}\n'
}

const currentOf = (text: string): unknown => {
  const s: unknown = JSON.parse(text)

  return isRecord(s) ? (s['statusLine'] ?? null) : null
}

/** The prebuilt script in the installed plugin, its source map beside it: the Release workflow builds both (tools/dist/build.ts). */
const PREBUILT = 'statusline/statusline.js'
const PREBUILT_PACKAGE = 'statusline/package.json'

/** A program's `--version` answer, or null when it is not on PATH or fails. */
async function versionOf($: EngineInterface, program: Runtime): Promise<string | null> {
  try {
    const r = await $.process.run([program, '--version'])

    return r.exitCode === 0 ? r.stdout.trim() : null
  } catch {
    return null
  }
}

/**
 * The runtime the status line will run on: Bun, the faster, when it is on PATH; otherwise Node from 22.3, the first
 * release with process.getBuiltinModule, which the script loads node:child_process with.
 * @param $ the engine interface
 * @returns the runtime, or why there is none
 */
export async function runtimeOf($: EngineInterface): Promise<{ runtime: Runtime } | { missing: string }> {
  if ((await versionOf($, 'bun')) !== null) return { runtime: 'bun' }
  const node = await versionOf($, 'node')
  const [major = 0, minor = 0] = (node ?? '').replace(/^v/, '').split('.').map(Number)

  if (major > 22 || (major === 22 && minor >= 3)) return { runtime: 'node' }

  return { missing: node === null ? 'neither `bun` nor `node` is on PATH' : `\`bun\` is not on PATH, and \`node\` is ${node}` }
}

const CANCELLED = 'Cancelled. Nothing was changed.'

// Writes settings.json's new text after a backup of the old. Answers what happened.
async function writeSettings($: EngineInterface, p: Paths, text: string, next: string): Promise<string> {
  const backup = `${p.dir}/settings.json.bak-${new Date().toISOString().replaceAll(':', '-')}`

  await $.fs.write(backup, text)
  await $.fs.write(p.settings, next)

  return `Wrote ${p.settings} (backup: ${backup}).`
}

/**
 * Whether a package.json is the one install copies (tools/dist/build.ts, STATUS_LINE_PACKAGE). It is recognised by
 * what it holds, not its bytes: it parses as JSON to an object whose only key is `type`, set to `"commonjs"`, so the
 * same object written with other spacing or line endings still counts. Anything else (another key, another type, a
 * file that is not JSON) is someone else's: install stops and changes nothing, and uninstall leaves it.
 * @param text the file's text
 * @returns true for ghostframe's own
 */
const isOurPackage = (text: string): boolean => {
  try {
    const pkg: unknown = JSON.parse(text)

    return isRecord(pkg) && pkg['type'] === 'commonjs' && Object.keys(pkg).length === 1
  } catch {
    return false
  }
}

// Install asks first, from the target path alone, and writes nothing before "Write it": the bundle, the previous entry
// and settings.json all come after it.
async function install($: EngineInterface, confirm: Confirm): Promise<string> {
  const found = await runtimeOf($)

  if ('missing' in found) {
    return `The status line runs on Bun, or on Node 22.3 or newer, and ${found.missing}. Install Bun (https://bun.sh) or Node (https://nodejs.org), then run /ghostframe-statusline install again.`
  }
  const prebuilt = `${$.plugin.root}/${PREBUILT}`

  if (!(await $.fs.exists(prebuilt))) {
    return `This copy of ghostframe has no prebuilt status line (${prebuilt}), as in a source checkout: run \`bun tools/dist/build.ts --statusline\` there, then install again.`
  }

  const p = await pathsOf($)
  const pkg = `${p.dir}/package.json`

  // A package.json there that install did not write is someone's: never overwritten, and uninstall never removes it.
  if ((await $.fs.exists(pkg)) && !isOurPackage(await $.fs.read(pkg))) {
    return `${pkg} is not one ghostframe wrote, so nothing was changed: move it, then install again.`
  }
  const text = await readSettings($, p)
  const current = currentOf(text)
  const plan = planOf(text, entryOf(p.script, found.runtime))
  const what = 'Installing ghostframe’s status line'

  if (plan.isChange) {
    say($, `${what} changes ${p.settings}:\n${plan.diff}`)
    if (!(await confirm(`${what}: copy ${p.script}, run by ${found.runtime}, and write this change to your user settings? A backup is kept.`))) return CANCELLED
  } else if (!(await confirm(`settings.json already runs ghostframe’s status line. Copy ${p.script} again?`))) {
    return CANCELLED
  }

  // The script; its source map, so a stack trace from it maps back to the source (docs/development/testing.md); and
  // the package.json beside it, which says it is CommonJS whatever a package.json above the config folder says.
  await $.fs.write(p.script, await $.fs.read(prebuilt))
  await $.fs.write(`${p.script}.map`, await $.fs.read(`${prebuilt}.map`))
  await $.fs.write(`${p.dir}/package.json`, await $.fs.read(`${$.plugin.root}/${PREBUILT_PACKAGE}`))

  if (!plan.isChange) return `Copied ${p.script}. settings.json already runs it; nothing else changed.`

  // Keep what was there before, once: a second install must not overwrite it with ghostframe's own entry.
  if (!isOurs(current)) await $.fs.write(p.previous, `${JSON.stringify({ statusLine: current }, null, 2)}\n`)

  // The outcome first: the engine's command row shows only the start of the text.
  return [
    await writeSettings($, p, text, plan.text),
    `Copied ${p.script}, run by ${found.runtime}.`,
    'Project settings (.claude/settings.json) can also set statusLine, and win over user settings.'
  ].join(' ')
}

async function uninstall($: EngineInterface, confirm: Confirm): Promise<string> {
  const p = await pathsOf($)
  const text = await readSettings($, p)

  if (!isOurs(currentOf(text))) return 'ghostframe’s status line is not in your user settings; nothing to undo.'

  let previous: StatusLineEntry | null = null

  if (await $.fs.exists(p.previous)) {
    const kept: unknown = JSON.parse(await $.fs.read(p.previous))
    const entry = isRecord(kept) ? kept['statusLine'] : null

    previous = isEntry(entry) ? entry : null
  }

  const plan = planOf(text, previous)
  const what = previous === null ? 'Removing ghostframe’s status line' : 'Restoring your previous status line'

  if (!plan.isChange) return 'Nothing to change.'

  say($, `${what} changes ${p.settings}:\n${plan.diff}`)
  if (!(await confirm(`${what}: write this change to your user settings? A backup is kept.`))) return CANCELLED

  const current = currentOf(text)
  const wrote = await writeSettings($, p, text, plan.text)

  return `${wrote} ${await removeInstalled($, p, isEntry(current) ? current.command : '')}`.trim()
}

// Removes each file it is given, run by the status line's own runtime: the engine's $.fs writes but cannot delete.
export const REMOVE: string = 'for (const f of process.argv.slice(1)) require("node:fs").rmSync(f, { force: true })'

/**
 * Takes out what install put in <config>/ghostframe/ for the status line to run: the script, its source map, and the
 * package.json beside it when it is still the one install wrote. The settings backups and the previous entry stay.
 * @param $ the engine interface
 * @param p the paths
 * @param command the status line command uninstall replaced, whose first word is the runtime that ran it
 * @returns what it removed, or why it left the files
 */
async function removeInstalled($: EngineInterface, p: Paths, command: string): Promise<string> {
  const pkg = `${p.dir}/package.json`
  const files = [p.script, `${p.script}.map`]
  const found: string[] = []

  for (const f of files) if (await $.fs.exists(f)) found.push(f)
  if ((await $.fs.exists(pkg)) && isOurPackage(await $.fs.read(pkg))) found.push(pkg)
  if (found.length === 0) return ''

  const named = command.split(' ')[0]
  const rt = named === 'bun' || named === 'node' ? { runtime: named } : await runtimeOf($)
  const leave = `It left ${found.join(', ')} in place: remove them by hand.`

  if ('missing' in rt) return `${leave} (${rt.missing})`
  try {
    const r = await $.process.run([rt.runtime, '-e', REMOVE, ...found])

    return r.exitCode === 0 ? `Removed ${found.join(', ')}.` : `${leave} (${rt.runtime} exited ${r.exitCode}: ${r.stderr.trim()})`
  } catch (error: unknown) {
    return `${leave} (${String(error)})`
  }
}

async function status($: EngineInterface): Promise<string> {
  const p = await pathsOf($)
  const current = currentOf(await readSettings($, p))
  const built = await $.fs.exists(p.script)

  if (isOurs(current)) {
    const installed = `ghostframe’s status line is installed: ${JSON.stringify(current)}${built ? '' : ` (but ${p.script} is missing: run install again)`}`
    // Only bash reads the '\'' form; on Windows without Git Bash, Claude Code runs the command through PowerShell.
    const isBashOnly = isEntry(current) && needsBash(current.command) && (await $.session.info()).platform === 'windows'

    return isBashOnly ? `${installed}. Its path holds a ' with $, \`, " or !, so it needs Git Bash: PowerShell cannot run it.` : installed
  }

  return current === null ? 'No status line is set in your user settings.' : `Your user settings run another status line: ${JSON.stringify(current)}`
}

/**
 * Runs one form of the command.
 * @param $ the engine interface
 * @param args what followed the command's name
 * @param confirm how the person approves a change (the engine's dialog by default)
 * @returns the command's output
 */
export async function runStatusline($: EngineInterface, args: string, confirm: Confirm = askPerson($)): Promise<string> {
  const verb = args.trim().split(/\s+/)[0] ?? ''

  try {
    if (verb === 'install') return flat(await install($, confirm))
    if (verb === 'uninstall') return flat(await uninstall($, confirm))
    if (verb === 'status' || verb === '') return flat(await status($))

    return flat(`Unknown option "${verb}". Use: /${COMMAND} install | uninstall | status`)
  } catch (error: unknown) {
    return flat(`${verb} stopped, settings.json unchanged: ${String(error)}`)
  }
}

/**
 * Adds `/ghostframe-statusline`: registered at session start, answered by `command.run`. The transcript's ledger owns
 * the plugin's one unmatched `session.start` hook (the engine refuses a second); this one matches the terminal surface,
 * the only one the command runs on.
 * @param on the `on` that `register` receives
 */
/**
 * The command as `/` lists it. `isTerminalOnly` (it asks the person at this terminal, so under `-p`, the SDK, Desktop,
 * VS Code and Remote Control it is not listed) is in Claude Code's CommandSpec from a release after 2.1.329, the
 * oldest in ghostframe's range, whose types lack it and whose engine ignores it. So the spec is built here rather
 * than written in the call: the call then checks every field CommandSpec has without refusing the one it lacks.
 * shortcut: write it in the call once the range starts at a release whose CommandSpec has isTerminalOnly.
 */
const SPEC = {
  name: COMMAND,
  description: 'Install, remove or check ghostframe’s status line in your user settings',
  argumentHint: 'install | uninstall | status',
  isTerminalOnly: true
} as const

export function registerStatusline(on: On): void {
  on('session.start', { surface: 'terminal' }, async ($, e, next) => {
    try {
      await $.command.register({ name: COMMAND, description: SPEC.description, isTerminalOnly: true }) // red check, reverted next commit

      return next(e)
    } finally {
      noteOwnTime($, 'session.start', next.budget)
    }
  })
  on('command.run', { command: COMMAND }, async ($, e, next) => {
    try {
      return { text: await runStatusline($, e.args) }
    } finally {
      noteOwnTime($, 'command.run ghostframe-statusline', next.budget)
    }
  })
}
