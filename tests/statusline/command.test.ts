import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import { forgetPrograms } from '../../hooks/shared/run'
import { REMOVE, runStatusline } from '../../hooks/statusline/command'
import { argvOf } from '../support/programs'

// `/ghostframe-statusline` on an in-memory disk (the dialog itself is checked live, tools/live): it never writes without a yes, always keeps
// a backup, changes only the statusLine entry, and uninstall gives back the entry that was there before.
const HOME = 'C:/Users/me'
const SETTINGS = `${HOME}/.claude/settings.json`
const PERSONAL = { type: 'command', command: 'bun ~/.claude/ghostframe-statusline.ts', padding: 0, refreshInterval: 10 }

type Disk = Map<string, string>

/** The installed plugin's prebuilt script, its map and its package.json (the dist branch's statusline/), apart from the user's disk. */
const ROOT = 'D:/plugins/ghostframe'
const PREBUILT = new Map([
  [`${ROOT}/statusline/statusline.js`, '// prebuilt'],
  [`${ROOT}/statusline/statusline.js.map`, '{"version":3}'],
  [`${ROOT}/statusline/package.json`, '{"type":"commonjs"}\n']
])

/** What is on PATH: Bun's version, Node's (`v24.22.3`), or null for not there; and whether the plugin has its script. */
/** `planted`: the working folder holds a bun and a node of its own, and PATH starts with `.` and an empty entry. */
type Machine = { bun?: string | null; node?: string | null; prebuilt?: boolean; home?: string; planted?: boolean }

// Each machine's PATH is a folder of its own, and the hooks forget the last machine's programs (hooks/shared/run.ts).
let machines = 0

// The engine interface as the command uses it, on an in-memory disk: env, fs, process.run and ui.log. Bun and Node, when
// there, are in the one folder on PATH, and runs name them by that path.
function machine(disk: Disk, m: Machine = {}): { $: EngineInterface; runs: string[][]; logs: string[] } {
  const { bun = '1.4.4', node = 'v24.22.3', prebuilt = true, home = HOME, planted = false } = m
  const runs: string[][] = []
  const logs: string[] = []
  const plugin = (path: string): string | undefined => (prebuilt ? PREBUILT.get(path) : undefined)
  const bin = `/machine-${++machines}/bin`
  // Another machine: the programs found on the last one's PATH are not this one's.
  forgetPrograms()
  const onPath = (path: string): boolean => (path === `${bin}/bun` && bun !== null) || (path === `${bin}/node` && node !== null)
  const $ = {
    plugin: { root: ROOT },
    session: { info: async () => ({ platform: 'linux' }) },
    env: { get: async (name: string) => (name === 'USERPROFILE' ? home : name === 'PATH' ? (planted ? `.::${bin}` : bin) : undefined) },
    fs: {
      exists: async (path: string) => disk.has(path) || plugin(path) !== undefined || onPath(path) || (planted && /^(?:\.[\\/])?(?:bun|node)$/.test(path)),
      read: async (path: string) => {
        const text = disk.get(path) ?? plugin(path)

        if (text === undefined) throw new Error(`ENOENT ${path}`)

        return text
      },
      write: async (path: string, text: string) => {
        disk.set(path, text)
      }
    },
    process: {
      run: async (path: string[]) => {
        // A program is run by its path on PATH, never by a bare name the current folder could answer.
        if (!onPath(path[0] ?? '')) throw new Error(`not run from PATH: ${path[0]}`)
        const argv = argvOf(path)

        runs.push(argv)
        const version = argv[0] === 'bun' ? bun : argv[0] === 'node' ? node : null

        if (version === null) throw new Error(`spawn ${argv[0]} ENOENT`)
        // Uninstall's removal: `<runtime> -e <script> <file>…` deletes each file named after the script.
        if (argv[1] === '-e') {
          for (const f of argv.slice(3)) disk.delete(f)

          return { exitCode: 0, stdout: '', stderr: '' }
        }
        if (argv[1] !== '--version') throw new Error(`unexpected run: ${argv.join(' ')}`)

        return { exitCode: 0, stdout: `${version}\n`, stderr: '' }
      }
    },
    ui: {
      log: (text: string) => {
        logs.push(text)
      }
    }
  }

  return { $: $ as unknown as EngineInterface, runs, logs }
}

const settings = (statusLine: unknown): string => `${JSON.stringify({ model: 'opus', statusLine, theme: 'dark' }, null, 2)}\n`
const yes = async (): Promise<boolean> => true
const no = async (): Promise<boolean> => false

test('install with neither bun nor node on PATH stops before touching anything, and names both', async () => {
  const disk: Disk = new Map([[SETTINGS, settings(PERSONAL)]])

  const { $ } = machine(disk, { bun: null, node: null })
  const out = await runStatusline($, 'install', yes)

  expect(out).toContain('neither `bun` nor `node` is on PATH')
  expect(out).toContain('https://bun.sh')
  expect(out).toContain('https://nodejs.org')
  expect([...disk.keys()]).toEqual([SETTINGS])
})

test('install with no bun and a node older than 22.3 says which node it found, and touches nothing', async () => {
  for (const node of ['v20.19.0', 'v22.2.0']) {
    const disk: Disk = new Map([[SETTINGS, settings(PERSONAL)]])
    const out = await runStatusline(machine(disk, { bun: null, node }).$, 'install', yes)

    expect(out).toContain(`\`bun\` is not on PATH, and \`node\` is ${node}`)
    expect(out).toContain('Node 22.3 or newer')
    expect([...disk.keys()]).toEqual([SETTINGS])
  }
})

test('install takes bun when it is on PATH, and node 22.3 or newer only without it', async () => {
  const command = async (m: Machine): Promise<string> => {
    const disk: Disk = new Map([[SETTINGS, settings(PERSONAL)]])

    await runStatusline(machine(disk, m).$, 'install', yes)

    return (JSON.parse(disk.get(SETTINGS) ?? '{}') as { statusLine: { command: string } }).statusLine.command
  }

  expect(await command({})).toBe(`bun '${HOME}/.claude/ghostframe/statusline.js'`)
  expect(await command({ bun: null })).toBe(`node '${HOME}/.claude/ghostframe/statusline.js'`)
  expect(await command({ bun: null, node: 'v22.3.0' })).toBe(`node '${HOME}/.claude/ghostframe/statusline.js'`)
})

test('a bun or node planted in the working folder, on a PATH that starts with `.`, is never run: only PATH`s absolute folder', async () => {
  const disk: Disk = new Map([[SETTINGS, settings(PERSONAL)]])
  const m = machine(disk, { planted: true, bun: null })

  // The machine refuses any run not by PATH's absolute folder, so a planted one would fail the install.
  await runStatusline(m.$, 'install', yes)
  // bun is planted only: it is never run, and the install takes PATH's node.
  expect(m.runs.map(r => r[0])).toEqual(['node'])
  expect((JSON.parse(disk.get(SETTINGS) ?? '{}') as { statusLine: { command: string } }).statusLine.command).toBe(
    `node '${HOME}/.claude/ghostframe/statusline.js'`
  )
})

test('install from a copy with no prebuilt script (a source checkout) says how to build it, and touches nothing', async () => {
  const disk: Disk = new Map([[SETTINGS, settings(PERSONAL)]])
  const out = await runStatusline(machine(disk, { prebuilt: false }).$, 'install', yes)

  expect(out).toContain('bun tools/dist/build.ts --statusline')
  expect([...disk.keys()]).toEqual([SETTINGS])
})

test('install, cancelled: settings.json is not changed', async () => {
  const disk: Disk = new Map([[SETTINGS, settings(PERSONAL)]])

  const { $ } = machine(disk)
  const out = await runStatusline($, 'install', no)

  expect(out).toContain('Cancelled')
  expect(disk.get(SETTINGS)).toBe(settings(PERSONAL))
})

test('install: copies the prebuilt script and its map, backs up settings.json, sets only statusLine, keeps the personal entry for uninstall', async () => {
  const disk: Disk = new Map([[SETTINGS, settings(PERSONAL)]])
  const { $, runs } = machine(disk)
  const out = await runStatusline($, 'install', yes)
  const after = JSON.parse(disk.get(SETTINGS) ?? '{}') as Record<string, unknown>
  const backups = [...disk.keys()].filter(k => k.includes('settings.json.bak-'))

  expect(disk.get(`${HOME}/.claude/ghostframe/statusline.js`)).toBe('// prebuilt')
  expect(disk.get(`${HOME}/.claude/ghostframe/statusline.js.map`)).toBe('{"version":3}')
  // Beside the script, so a package.json above the config folder that says "type": "module" never applies to it.
  expect(disk.get(`${HOME}/.claude/ghostframe/package.json`)).toBe('{"type":"commonjs"}\n')
  // It builds nothing: the only programs it runs are the runtimes' --version.
  expect(runs.every(r => r[1] === '--version')).toBe(true)
  expect(after).toEqual({
    model: 'opus',
    statusLine: { type: 'command', command: `bun '${HOME}/.claude/ghostframe/statusline.js'`, padding: 0, refreshInterval: 10 },
    theme: 'dark'
  })
  expect(backups.length).toBe(1)
  expect(disk.get(backups[0] ?? '')).toBe(settings(PERSONAL))
  expect(JSON.parse(disk.get(`${HOME}/.claude/ghostframe/statusline-previous.json`) ?? '{}')).toEqual({ statusLine: PERSONAL })
  expect(out).toContain('Project settings (.claude/settings.json) can also set statusLine')

  // A second install changes nothing and keeps the personal entry as the one to restore.
  expect(await runStatusline($, 'install', yes)).toContain('already runs it')
  expect(JSON.parse(disk.get(`${HOME}/.claude/ghostframe/statusline-previous.json`) ?? '{}')).toEqual({ statusLine: PERSONAL })

  // Uninstall restores the personal entry, with another backup.
  expect(await runStatusline($, 'uninstall', yes)).toContain('Wrote')
  expect(JSON.parse(disk.get(SETTINGS) ?? '{}')).toEqual(JSON.parse(settings(PERSONAL)))
  expect([...disk.keys()].filter(k => k.includes('settings.json.bak-')).length).toBeGreaterThanOrEqual(1)
  expect(await runStatusline($, 'uninstall', yes)).toContain('nothing to undo')
})

test('install where no status line was set, then uninstall removes the entry', async () => {
  const disk: Disk = new Map([[SETTINGS, '{\n  "model": "opus"\n}\n']])

  const { $ } = machine(disk)
  await runStatusline($, 'install', yes)
  expect(await runStatusline($, 'status', yes)).toContain('is installed')
  await runStatusline($, 'uninstall', yes)
  expect(disk.get(SETTINGS)).toBe('{\n  "model": "opus"\n}\n')
})

test('a settings.json that is not JSON stops the install with settings unchanged', async () => {
  const disk: Disk = new Map([[SETTINGS, '{ "model": ']])

  const { $ } = machine(disk)
  const out = await runStatusline($, 'install', yes)

  expect(out).toContain('settings.json unchanged')
  expect(disk.get(SETTINGS)).toBe('{ "model": ')
})

test('status names another status line, and an unknown option says what the options are', async () => {
  const { $ } = machine(new Map([[SETTINGS, settings(PERSONAL)]]))

  expect(await runStatusline($, 'status', yes)).toContain('run another status line')
  expect(await runStatusline($, 'remove', yes)).toContain('install | uninstall | status')
})

// The engine draws each transcript row on one line and labels it with the plugin's name itself: live, a newline drew
// as a replacement character and our own "ghostframe:" made it "ghostframe: ghostframe:".
// oxlint-disable-next-line no-control-regex -- control characters are what it looks for
const CONTROL = /[\u0000-\u001f\u007f]/

test('every message is one line with no control characters, and none adds its own "ghostframe:"', async () => {
  const messages: string[] = []
  const tabbed = '{\r\n\t"model": "opus",\r\n\t"statusLine": {"type": "command", "command": "bun ~/.claude/ghostframe-statusline.ts"}\r\n}\r\n'
  const cases: [Disk, Machine, string, () => Promise<boolean>][] = [
    [new Map([[SETTINGS, settings(PERSONAL)]]), {}, 'install', yes],
    [new Map([[SETTINGS, settings(PERSONAL)]]), {}, 'install', no],
    [new Map([[SETTINGS, tabbed]]), {}, 'install', yes],
    [new Map([[SETTINGS, settings(PERSONAL)]]), { bun: null }, 'install', yes],
    [new Map([[SETTINGS, settings(PERSONAL)]]), { bun: null, node: null }, 'install', yes],
    [new Map([[SETTINGS, settings(PERSONAL)]]), { bun: null, node: 'v20.19.0\n' }, 'install', yes],
    [new Map([[SETTINGS, settings(PERSONAL)]]), { prebuilt: false }, 'install', yes],
    [new Map([[SETTINGS, '{ "model": ']]), {}, 'install', yes],
    [new Map([[SETTINGS, settings(PERSONAL)]]), {}, 'status', yes],
    [new Map([[SETTINGS, settings(PERSONAL)]]), {}, 'bogus', yes]
  ]

  for (const [disk, m, verb, confirm] of cases) {
    const { $, logs } = machine(disk, m)

    messages.push(await runStatusline($, verb, confirm), ...logs)
    if (verb === 'install' && confirm === yes && disk.get(SETTINGS)?.includes('statusline.js') === true) {
      messages.push(await runStatusline($, 'uninstall', yes), ...logs)
    }
  }

  expect(messages.length).toBeGreaterThan(20)
  for (const m of messages) {
    expect(CONTROL.test(m)).toBe(false)
    expect(/^\s*ghostframe:/i.test(m)).toBe(false)
  }
})

test('the diff is one transcript row per line, its - and + prefixes kept', async () => {
  const { $, logs } = machine(new Map([[SETTINGS, settings(PERSONAL)]]))

  await runStatusline($, 'install', no)

  expect(logs[0]).toBe(`Installing ghostframe\u2019s status line changes ${SETTINGS}:`)
  expect(logs).toContain('-     "command": "bun ~/.claude/ghostframe-statusline.ts",')
  expect(logs).toContain(`+     "command": "bun '${HOME}/.claude/ghostframe/statusline.js'",`)
  expect(logs.every(l => !l.includes('\n'))).toBe(true)
})

// Cancel (Esc counts as Cancel) writes no file at all: not the bundle, not the previous entry, not a backup.
const DIR = `${HOME}/.claude/ghostframe/`
const folder = (disk: Disk): [string, string][] => [...disk.entries()].filter(([k]) => k.startsWith(DIR)).toSorted(([a], [b]) => a.localeCompare(b))

test('install, cancelled, with no ghostframe folder yet: no folder, no script, settings.json unchanged', async () => {
  const disk: Disk = new Map([[SETTINGS, settings(PERSONAL)]])
  const { $ } = machine(disk)

  expect(await runStatusline($, 'install', no)).toBe('Cancelled. Nothing was changed.')
  expect(folder(disk)).toEqual([])
  expect([...disk.keys()]).toEqual([SETTINGS])
  expect(disk.get(SETTINGS)).toBe(settings(PERSONAL))
})

test('install, cancelled, over an earlier install and uninstall: the folder keeps the same files and contents', async () => {
  const disk: Disk = new Map([[SETTINGS, settings(PERSONAL)]])
  const { $ } = machine(disk)

  await runStatusline($, 'install', yes)
  await runStatusline($, 'uninstall', yes)
  // The folder now holds the previous entry and backups; an older script there shows whether Cancel copies.
  disk.set(`${DIR}statusline.js`, '// an older script')
  const before = folder(disk)
  const text = disk.get(SETTINGS)

  expect(await runStatusline($, 'install', no)).toBe('Cancelled. Nothing was changed.')
  expect(folder(disk)).toEqual(before)
  expect(disk.get(SETTINGS)).toBe(text)
})

test('uninstall takes out the script, its map and its package.json, and leaves the rest of the folder as it was', async () => {
  const disk: Disk = new Map([
    [SETTINGS, settings(PERSONAL)],
    [`${DIR}notes.txt`, 'a file of the user’s own']
  ])
  const { $, runs } = machine(disk)

  await runStatusline($, 'install', yes)
  const before = folder(disk).filter(([k]) => !/statusline\.js(\.map)?$|package\.json$/.test(k))
  const out = await runStatusline($, 'uninstall', yes)

  expect(out).toContain(`Removed ${DIR}statusline.js, ${DIR}statusline.js.map, ${DIR}package.json.`)
  // Removed with the runtime the command ran on, which install found.
  expect(runs.at(-1)?.slice(0, 2)).toEqual(['bun', '-e'])
  expect(folder(disk).filter(([k]) => !k.includes('settings.json.bak-'))).toEqual(before.filter(([k]) => !k.includes('settings.json.bak-')))
  expect(disk.get(`${DIR}notes.txt`)).toBe('a file of the user’s own')
  expect([...disk.keys()].some(k => /statusline\.js|package\.json/.test(k))).toBe(false)
})

test('install over an older Bun-only install (a script, no package.json) writes the package.json too', async () => {
  const older = { type: 'command', command: `bun '${HOME}/.claude/ghostframe/statusline.js'`, padding: 0, refreshInterval: 10 }
  const disk: Disk = new Map([
    [SETTINGS, settings(older)],
    [`${DIR}statusline.js`, '// built by bun build --target=bun']
  ])

  expect(await runStatusline(machine(disk).$, 'install', yes)).toContain('Copied')
  expect(disk.get(`${DIR}statusline.js`)).toBe('// prebuilt')
  expect(disk.get(`${DIR}package.json`)).toBe('{"type":"commonjs"}\n')
})

test('a package.json in the folder that ghostframe did not write stops install, and uninstall leaves it', async () => {
  const theirs = '{"type":"module","name":"mine"}\n'
  const disk: Disk = new Map([
    [SETTINGS, settings(PERSONAL)],
    [`${DIR}package.json`, theirs]
  ])
  const { $ } = machine(disk)

  expect(await runStatusline($, 'install', yes)).toContain('is not one ghostframe wrote, so nothing was changed')
  expect(disk.get(SETTINGS)).toBe(settings(PERSONAL))
  // Installed by an older ghostframe, before it wrote a package.json: uninstall takes the script and keeps theirs.
  disk.set(SETTINGS, settings({ type: 'command', command: `bun '${HOME}/.claude/ghostframe/statusline.js'`, padding: 0, refreshInterval: 10 }))
  disk.set(`${DIR}statusline.js`, '// older')
  expect(await runStatusline($, 'uninstall', yes)).toContain(`Removed ${DIR}statusline.js.`)
  expect(disk.get(`${DIR}package.json`)).toBe(theirs)
})

test('uninstall passes the files to remove as arguments, never in the code, even with a quote and a space in the path', async () => {
  const home = "C:/Users/Jo O'Neil"
  const dir = `${home}/.claude/ghostframe`
  const disk: Disk = new Map([[`${home}/.claude/settings.json`, settings(PERSONAL)]])
  const { $, runs } = machine(disk, { home })

  await runStatusline($, 'install', yes)
  expect(await runStatusline($, 'uninstall', yes)).toContain('Removed')

  const removal = runs.at(-1) ?? []

  expect(removal).toEqual(['bun', '-e', REMOVE, `${dir}/statusline.js`, `${dir}/statusline.js.map`, `${dir}/package.json`])
  // The code is the same fixed text whatever the folder is called: no path, quote or space of the user's in it.
  expect(REMOVE.includes('Users')).toBe(false)
  expect([...disk.keys()].filter(k => k.startsWith(dir) && /statusline\.js|package\.json/.test(k))).toEqual([])
})

test('a package.json is ghostframe’s only when it is {"type":"commonjs"} and nothing else', async () => {
  const cases: [string, boolean][] = [
    ['{"type":"commonjs"}\n', true],
    ['{ "type": "commonjs" }\r\n', true],
    ['{"type":"commonjs","name":"x"}', false],
    ['{"type":"module"}', false],
    ['not json', false],
    ['[]', false]
  ]

  for (const [text, isOurs] of cases) {
    const disk: Disk = new Map([
      [SETTINGS, settings(PERSONAL)],
      [`${DIR}package.json`, text]
    ])
    const out = await runStatusline(machine(disk).$, 'install', yes)

    expect(out.includes('is not one ghostframe wrote')).toBe(!isOurs)
    if (!isOurs) expect(disk.get(SETTINGS)).toBe(settings(PERSONAL))
  }
})

test('uninstall, cancelled: the folder and settings.json are unchanged', async () => {
  const disk: Disk = new Map([[SETTINGS, settings(PERSONAL)]])
  const { $ } = machine(disk)

  await runStatusline($, 'install', yes)
  const before = folder(disk)
  const text = disk.get(SETTINGS)

  expect(await runStatusline($, 'uninstall', no)).toBe('Cancelled. Nothing was changed.')
  expect(folder(disk)).toEqual(before)
  expect(disk.get(SETTINGS)).toBe(text)
})

test('install when settings.json already runs it asks before copying again, and Cancel keeps the old script', async () => {
  const disk: Disk = new Map([[SETTINGS, settings(PERSONAL)]])
  const { $ } = machine(disk)

  await runStatusline($, 'install', yes)
  disk.set(`${DIR}statusline.js`, '// an older script')
  const before = folder(disk)

  expect(await runStatusline($, 'install', no)).toBe('Cancelled. Nothing was changed.')
  expect(folder(disk)).toEqual(before)
  expect(await runStatusline($, 'install', yes)).toContain('Copied')
  expect(disk.get(`${DIR}statusline.js`)).toBe('// prebuilt')
})

test('status on Windows says in one line when the installed path needs Git Bash, and only then', async () => {
  const bashOnly = { type: 'command', command: "bun 'C:/Users/O'\\''Neil$x/.claude/ghostframe/statusline.js'", padding: 0, refreshInterval: 10 }
  const quoted = { ...bashOnly, command: `bun "C:/Users/O'Neil/.claude/ghostframe/statusline.js"` }
  const on = (statusLine: unknown, platform: string): EngineInterface => {
    const { $ } = machine(new Map([[SETTINGS, settings(statusLine)]]))

    return Object.assign($, { session: { info: async () => ({ platform }) } })
  }
  const windows = await runStatusline(on(bashOnly, 'windows'), 'status', yes)

  expect(windows).toContain('is installed')
  expect(windows).toContain('needs Git Bash')
  expect(windows).not.toContain('\n')
  expect(await runStatusline(on(bashOnly, 'linux'), 'status', yes)).not.toContain('Git Bash')
  expect(await runStatusline(on(quoted, 'windows'), 'status', yes)).not.toContain('Git Bash')
})
