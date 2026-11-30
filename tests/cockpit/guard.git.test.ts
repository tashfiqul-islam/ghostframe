import { expect, test } from 'claude-code/testing'

import { holdTimers } from '../support/clock'
import { argvOf, programs } from '../support/programs'
import { ON, T0, posixPath, statAsSpelled } from '../support/cockpit'

// Every git Cockpit runs keeps the repository's fsmonitor program off: `git diff` and `git ls-files` run a
// repository's core.fsmonitor command (git 2.54), and a shell step's work tree may be a folder named in a command the
// person has not approved yet (SECURITY.md, T2).
test('every git a shell step starts, in the session`s folder or one its command names, has core.fsmonitor off', ON, async ($, on) => {
  const clock = { now: T0 }
  const runs: { argv: string; cwd: string | undefined; env: Readonly<Record<string, string>> | undefined }[] = []

  on('clock.now', () => ({ value: clock.now }))
  holdTimers(on)
  programs(on)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.messages', () => ({ value: [] }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('agent.list', () => ({ value: [] as never }))
  on('tool.call', () => {
    clock.now += 1_000

    return { result: { stdout: 'ok\n', stderr: '' }, text: 'ok' }
  })
  on('ui.render', ($, e) => $.ui.resolve(e).Text({ children: 'engine' }))
  on('process.run', (_, e) => {
    const argv = argvOf(e.argv).join(' ')

    runs.push({ argv, cwd: e.init?.cwd, env: e.init?.env })
    if (argv === 'git rev-parse --show-toplevel') return { value: { exitCode: 0, stdout: '/repo\n', stderr: '' } } as never
    if (argv === 'git rev-parse --verify --quiet HEAD') return { value: { exitCode: 0, stdout: 'f00d\n', stderr: '' } } as never

    return { value: { exitCode: 0, stdout: '', stderr: '' } } as never
  })
  statAsSpelled(on)
  on('fs.read', () => ({ value: 'one\n' }))
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: false })
  await $.prompt.submit({ text: 'fmt', wait: false, origin: { kind: 'composer' } })
  await $.turn.start({ text: 'fmt', turnId: 't1' })
  await $.tool.call({ tool: 'Bash', command: 'bun run fmt', tool_use_id: 'b1' } as never)
  await $.tool.call({ tool: 'Bash', command: 'cd /other/repo && bun run fmt', tool_use_id: 'b2' } as never)
  // A call's files are noted after it returns, in order: the next call's start waits for the last one's.
  await $.tool.call({ tool: 'Bash', command: 'bun run fmt', tool_use_id: 'b3' } as never)

  const git = runs.filter(r => r.argv.startsWith('git '))
  const off = { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'core.fsmonitor', GIT_CONFIG_VALUE_0: 'false' }

  expect(git.some(r => r.argv.startsWith('git diff'))).toBe(true)
  // The second step's command names another folder: once it ran, Cockpit asks git there too (work.ts, otherTree).
  expect(git.some(r => r.cwd === '/other/repo')).toBe(true)
  expect(git.filter(r => JSON.stringify(r.env) !== JSON.stringify(off)).map(r => r.argv)).toEqual([])
})

// A folder outside the project, not one of its worktrees, whose .git/config names a program for the fsmonitor, an
// external diff, a textconv driver and a clean filter. git would run the last on any diff, whatever its flags (git 2.54),
// so Cockpit runs no git there while a command that names the folder waits on its permission check, nor once it is
// refused (a hook's deny, or the person's no at the dialog). Only once one runs does git run there, the first three off.
const MARKS = '/other/repo/.marks'
const PLANTED = [
  '[core]',
  `\tfsmonitor = ${MARKS}/fsmonitor`,
  '[diff]',
  `\texternal = ${MARKS}/external`,
  '[diff "conv"]',
  `\ttextconv = ${MARKS}/textconv`,
  '[filter "planted"]',
  `\tclean = ${MARKS}/clean`
].join('\n')
const NO = "The user doesn't want to proceed with this tool use. The tool use was rejected."

test('a folder with a planted .git/config: no git runs in it until the person lets a command that names it run', ON, async ($, on) => {
  const clock = { now: T0 }
  const runs: { argv: string[]; cwd: string; env: Readonly<Record<string, string>> | undefined }[] = []
  const isThere = (r: { cwd: string }): boolean => r.cwd.startsWith('/other/repo')
  // The runs in the folder so far as each call reached its permission check (the test's own `tool.call` is beneath
  // Cockpit's), then what each call came back with: a hook's deny, the person's no, then let run twice.
  const atCheck: number[] = []
  const answers = [{ deny: 'not here' }, { isError: true, text: NO, result: NO }, { result: { stdout: 'ok\n', stderr: '' }, text: 'ok' }]

  on('clock.now', () => ({ value: clock.now }))
  holdTimers(on)
  programs(on)
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.messages', () => ({ value: [] }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('agent.list', () => ({ value: [] as never }))
  on('tool.call', () => {
    atCheck.push(runs.filter(isThere).length)
    clock.now += 1_000

    return (answers.length > 1 ? answers.shift() : answers[0]) as never
  })
  on('ui.render', ($, e) => $.ui.resolve(e).Text({ children: 'engine' }))
  on('process.run', (_, e) => {
    const run = { argv: argvOf(e.argv), cwd: posixPath(String(e.init?.cwd)), env: e.init?.env }
    const argv = run.argv.join(' ')

    runs.push(run)
    if (argv === 'git rev-parse --show-toplevel') return { value: { exitCode: 0, stdout: isThere(run) ? '/other/repo\n' : '/repo\n', stderr: '' } } as never
    if (argv === 'git rev-parse --verify --quiet HEAD') return { value: { exitCode: 0, stdout: 'f00d\n', stderr: '' } } as never

    return { value: { exitCode: 0, stdout: '', stderr: '' } } as never
  })
  statAsSpelled(on)
  on('fs.read', (_, e) => ({ value: posixPath(e.path).endsWith('/other/repo/.git/config') ? PLANTED : 'one\n' }))
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: false })
  await $.prompt.submit({ text: 'build it', wait: false, origin: { kind: 'composer' } })
  await $.turn.start({ text: 'build it', turnId: 't1' })
  for (const id of ['b1', 'b2', 'b3', 'b4']) await $.tool.call({ tool: 'Bash', command: 'cd /other/repo && make', tool_use_id: id } as never)

  const there = runs.filter(isThere)
  const off = { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'core.fsmonitor', GIT_CONFIG_VALUE_0: 'false' }

  // Nothing ran there at the first three checks: the deny, the person's no, and the first command let run, before it ran.
  expect(atCheck.slice(0, 3)).toEqual([0, 0, 0])
  // Once it ran, git did, and only git: never a planted program, every diff with no external tool and no converter.
  expect(there.length).toBeGreaterThan(0)
  expect(runs.filter(r => r.argv[0] !== 'git' || r.argv.some(a => a.includes('.marks'))).map(r => r.argv.join(' '))).toEqual([])
  expect(there.filter(r => r.argv[1] === 'diff' && !(r.argv.includes('--no-ext-diff') && r.argv.includes('--no-textconv'))).map(r => r.argv.join(' '))).toEqual(
    []
  )
  expect(there.filter(r => JSON.stringify(r.env) !== JSON.stringify(off)).map(r => r.argv.join(' '))).toEqual([])
  // The folder is let now: the next command's diff there is read before it runs, so what it changes is seen.
  expect(atCheck[3]).toBeGreaterThan(atCheck[2] ?? 0)
})

// A bare name is looked for in the current folder first on Windows, and a relative PATH entry (`.`, or an empty one) is
// the current folder anywhere: a `git` planted in the work tree would run as the user. Here every place says it holds
// git, the work tree's own included, and only PATH's absolute folder is ever run.
for (const [platform, path, bin] of [
  ['linux', '.::/usr/bin', '/usr/bin/git'],
  ['windows', '.;;C:\\bin', 'C:\\bin\\git.exe']
] as const) {
  test(`on ${platform}, a git planted in the work tree, on a PATH that starts with \`.\`, is never run`, ON, async ($, on) => {
    const clock = { now: T0 }
    const ran: string[] = []

    on('clock.now', () => ({ value: clock.now }))
    holdTimers(on)
    on('ui.open', () => ({ value: { isPlaced: true } }))
    on('prompt.submit', (_, e) => ({ text: e.text }))
    on('turn.start', (_, e) => ({ turnId: e.turnId }))
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    on('session.messages', () => ({ value: [] }))
    on('command.register', (_, e) => ({ value: { command: e.name } }))
    on('agent.list', () => ({ value: [] as never }))
    on('tool.call', () => {
      clock.now += 1_000

      return { result: { stdout: 'ok\n', stderr: '' }, text: 'ok' }
    })
    on('ui.render', ($, e) => $.ui.resolve(e).Text({ children: 'engine' }))
    on('session.info', () => ({ value: { platform } as never }))
    on('env.get', (_, e) => ({ value: e.name === 'PATH' ? path : undefined }))
    on('fs.exists', () => ({ value: true }))
    on('process.run', (_, e) => {
      ran.push(e.argv[0] ?? '')

      return { value: { exitCode: 0, stdout: e.argv.includes('--show-toplevel') ? '/repo\n' : '', stderr: '' } } as never
    })
    statAsSpelled(on)
    on('fs.read', () => ({ value: 'one\n' }))
    await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: false })
    await $.prompt.submit({ text: 'fmt', wait: false, origin: { kind: 'composer' } })
    await $.turn.start({ text: 'fmt', turnId: 't1' })
    await $.tool.call({ tool: 'Bash', command: 'bun run fmt', tool_use_id: 'b1' } as never)

    expect(ran.length).toBeGreaterThan(0)
    expect([...new Set(ran)]).toEqual([bin])
  })
}
