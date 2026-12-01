// What the gate needs before it starts, named plainly. Without this, a stale install or a missing generated tsconfig
// base shows up later as a type error or a lint crash that names neither.
//
// - tools/node_modules holds every dev tool at the exact version tools/package.json pins (it pins exact versions).
// - The engine's generated tsconfig bases exist: .claude-plugin/types/tsconfig.json, which tsconfig.json extends, and
//   tools/perf/probe/.claude-plugin/types/tsconfig.json, which the probe's tsconfig.json extends. A local Claude Code
//   session writes them (docs/development/testing.md); they are never committed.
//
//   bun tools/scripts/preflight.ts --check       the checkout is ready for the gate (the gate runs this first)
//   bun tools/scripts/preflight.ts --self-test   the checks catch what they should
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

const INSTALL = 'bun install --cwd tools --frozen-lockfile'
const BASES = ['.claude-plugin/types/tsconfig.json', 'tools/perf/probe/.claude-plugin/types/tsconfig.json']

const jsonOf = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'))
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * The dev tools whose installed version is not the one tools/package.json pins.
 * @param root the repository root
 * @returns one problem per missing or other-version package; empty when the install matches
 */
export function staleTools(root: string): string[] {
  const pkg = jsonOf(join(root, 'tools', 'package.json'))
  const pinned = ['dependencies', 'devDependencies'].flatMap(key => (isRecord(pkg) && isRecord(pkg[key]) ? Object.entries(pkg[key]) : []))

  return pinned.flatMap(([name, want]) => {
    const at = join(root, 'tools', 'node_modules', name, 'package.json')

    if (!existsSync(at)) return [`${name} ${String(want)} is not installed`]
    const meta = jsonOf(at)
    const version = isRecord(meta) && typeof meta['version'] === 'string' ? meta['version'] : 'unversioned'

    return version === want ? [] : [`${name} is ${version}, tools/package.json pins ${String(want)}`]
  })
}

/**
 * The generated tsconfig bases that are missing.
 * @param root the repository root
 * @returns the missing bases, repository-relative
 */
export const missingBases = (root: string): string[] => BASES.filter(base => !existsSync(join(root, base)))

/**
 * Every problem, as the gate prints it.
 * @param root the repository root
 * @returns the lines to print; empty when the checkout is ready
 */
export function problemsOf(root: string): string[] {
  const stale = staleTools(root)
  const bases = missingBases(root)

  return [
    ...(stale.length === 0 ? [] : [`tools/node_modules is stale (run \`${INSTALL}\`):`, ...stale.map(s => `  ${s}`)]),
    ...bases.map(
      base =>
        `${base} is missing: the engine's generated tsconfig base. A local Claude Code session that loads the plugin writes it (docs/development/testing.md); the probe's is a copy of the root's.`
    )
  ]
}

const fail = (what: string): never => {
  throw new Error(`preflight self-test: ${what}`)
}

function selfTest(): void {
  const root = mkdtempSync(join(tmpdir(), 'gf-preflight-'))

  try {
    selfTestIn(root)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

function selfTestIn(root: string): void {
  const write = (path: string, json: unknown): void => {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), JSON.stringify(json))
  }

  write('tools/package.json', { devDependencies: { oxlint: '1.93.0', '@types/bun': '1.4.4' } })
  write('tools/node_modules/oxlint/package.json', { version: '1.92.0' })
  const stale = problemsOf(root).join('\n')

  if (!stale.includes('tools/node_modules is stale')) fail('a stale install passed')
  if (!stale.includes('oxlint is 1.92.0, tools/package.json pins 1.93.0')) fail('an other-version package went unnamed')
  if (!stale.includes('@types/bun 1.4.4 is not installed')) fail('a missing package went unnamed')
  if (!BASES.every(base => stale.includes(`${base} is missing`))) fail('a missing tsconfig base went unnamed')

  write('tools/node_modules/oxlint/package.json', { version: '1.93.0' })
  write('tools/node_modules/@types/bun/package.json', { version: '1.4.4' })
  for (const base of BASES) write(base, {})
  if (problemsOf(root).length > 0) fail(`a ready checkout failed: ${problemsOf(root).join('; ')}`)
  console.log('preflight self-test: ok')
}

const [mode] = process.argv.slice(2)

if (mode === '--self-test') {
  selfTest()
} else if (mode === '--check') {
  const problems = problemsOf(join(import.meta.dirname, '..', '..'))

  if (problems.length > 0) {
    console.error(`preflight: the checkout is not ready for the gate:\n${problems.join('\n')}`)
    process.exit(1)
  }
  console.log('preflight: tools/node_modules matches tools/package.json; the generated tsconfig bases are present.')
} else {
  console.error('usage: bun tools/scripts/preflight.ts --check | --self-test')
  process.exit(2)
}
