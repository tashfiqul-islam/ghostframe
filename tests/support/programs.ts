// Programs as the hooks find them (hooks/shared/run.ts): by PATH's absolute folders and the platform, never by a bare
// name. A test whose hooks run git, bun or node answers both through `programs`, and reads each run by `argvOf`.
import { posixPath } from './cockpit'
import type { On } from './engine'

/** The one folder on PATH, on Windows and elsewhere. */
export const BIN = { windows: 'C:\\bin', other: '/usr/bin' } as const

/**
 * Answers the platform (`$.session.info`), PATH (`$.env.get`, with `env`'s variables; every other unset) and which programs are in its
 * folder (`$.fs.exists`): git, bun and node, unless `missing` names one.
 * @param on the test's `on`
 * @param platform the platform the engine reports
 * @param missing programs not on PATH
 * @param env the other variables the test sets
 */
export function programs(on: On, platform = 'linux', missing: readonly string[] = [], env: Readonly<Record<string, string>> = {}): void {
  const bin = platform === 'windows' ? BIN.windows : BIN.other

  on('session.info', () => ({ value: { platform } as never }))
  on('env.get', (_, e) => ({ value: e.name === 'PATH' ? bin : env[e.name] }))
  on('fs.exists', (_, e) => {
    const name = /[\\/](\w+)(?:\.exe)?$/.exec(e.path)?.[1] ?? ''

    // The harness hands a path as the host spells it (`D:\usr\bin\git` on Windows): compared as POSIX spells it.
    return { value: posixPath(e.path).startsWith(`${posixPath(bin)}/`) && ['git', 'bun', 'node'].includes(name) && !missing.includes(name) }
  })
}

/**
 * A run as a test reads it: the program's name (the hooks run it by its absolute path), then its arguments.
 * @param argv the run's argument vector
 * @returns it, its first word the program's name
 */
export const argvOf = (argv: readonly string[]): string[] => [(argv[0] ?? '').replace(/^.*[\\/]/, '').replace(/\.exe$/i, ''), ...argv.slice(1)]
