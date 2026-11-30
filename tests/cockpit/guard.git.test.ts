import { expect, test } from 'claude-code/testing'

import { holdTimers } from '../support/clock'
import { argvOf, programs } from '../support/programs'
import { ON, T0, statAsSpelled } from '../support/cockpit'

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

  const git = runs.filter(r => r.argv.startsWith('git '))
  const off = { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'core.fsmonitor', GIT_CONFIG_VALUE_0: 'false' }

  expect(git.some(r => r.argv.startsWith('git diff'))).toBe(true)
  // The second step's command names another folder: Cockpit asks git there too (work.ts, otherTree).
  expect(git.some(r => r.cwd === '/other/repo')).toBe(true)
  expect(git.filter(r => JSON.stringify(r.env) !== JSON.stringify(off)).map(r => r.argv)).toEqual([])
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
