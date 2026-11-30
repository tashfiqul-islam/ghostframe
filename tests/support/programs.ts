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
  const isWindows = platform === 'windows'
  const bin = isWindows ? BIN.windows : BIN.other
  const fileOf = (name: string): string => (isWindows ? `C:/bin/${name}.exe` : `/usr/bin/${name}`)

  on('session.info', () => ({ value: { platform } as never }))
  on('env.get', (_, e) => ({ value: e.name === 'PATH' ? bin : env[e.name] }))
  on('fs.exists', (_, e) => {
    // The harness hands a path as the host spells it: on Windows, `/usr/bin/git` as `D:\usr\bin\git`; elsewhere,
    // `C:\bin\git.exe` (no root there) after the host's current folder. Each compared as the hooks spelled it.
    const at = e.path.replaceAll('\\', '/')
    const isThere = (name: string): boolean => (isWindows ? at === fileOf(name) || at.endsWith(`/${fileOf(name)}`) : posixPath(e.path) === fileOf(name))

    return { value: ['git', 'bun', 'node'].some(name => !missing.includes(name) && isThere(name)) }
  })
}

/**
 * A run as a test reads it: the program's name (the hooks run it by its absolute path), then its arguments.
 * @param argv the run's argument vector
 * @returns it, its first word the program's name
 */
export const argvOf = (argv: readonly string[]): string[] => [(argv[0] ?? '').replace(/^.*[\\/]/, '').replace(/\.exe$/i, ''), ...argv.slice(1)]
