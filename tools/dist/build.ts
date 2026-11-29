// The dist branch's contents (docs/development/releasing.md, "The dist branch"): the plugin's runtime set, named in
// tools/dist/manifest.json, plus a marketplace.json and a README written for that branch. Users add the branch
// (`tashfiqul-islam/ghostframe#dist`), so an install downloads about 0.4 MB instead of the whole repository.
//
//   bun tools/dist/build.ts --check        every file the runtime imports is in the manifest (the gate runs this)
//   bun tools/dist/build.ts --out <dir>    writes the branch's files into <dir>, which must be empty or missing
//   bun tools/dist/build.ts --self-test    the check catches what it should
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'

import { isRecord } from '../../hooks/shared/calls/fields'

const REPO = join(import.meta.dirname, '..', '..')
const MANIFEST = join('tools', 'dist', 'manifest.json')

/** The status line's entry point: not a component, `/ghostframe-statusline install` bundles it (hooks/statusline/command.ts). */
const STATUS_LINE = 'statusline/main.ts'

/** Files the runtime reads by path rather than by import: the engine reads both, and the hooks read plugin.json's version. */
const REQUIRED = ['.claude-plugin/plugin.json', 'hooks/hooks.json']

type Manifest = { include: string[]; exclude: string[] }

const posix = (path: string): string => path.replaceAll('\\', '/')
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every(s => typeof s === 'string')

/**
 * The manifest at a repository root.
 * @param root the repository root
 * @returns its include and exclude globs
 */
function manifestOf(root: string): Manifest {
  const m: unknown = JSON.parse(readFileSync(join(root, MANIFEST), 'utf8'))

  if (typeof m !== 'object' || m === null || !('include' in m) || !('exclude' in m) || !strings(m.include) || !strings(m.exclude))
    throw new Error(`${MANIFEST} needs "include" and "exclude" arrays of globs`)

  return { include: m.include, exclude: m.exclude }
}

/**
 * The runtime set: every file an include glob matches and no exclude glob does.
 * @param root the repository root
 * @returns repository-relative paths, sorted
 */
export function runtimeFiles(root: string): string[] {
  const { include, exclude } = manifestOf(root)
  const out = new Set<string>()

  for (const pattern of include) {
    const matched = [...new Bun.Glob(pattern).scanSync({ cwd: root, dot: true })].map(posix)

    if (matched.length === 0) throw new Error(`${MANIFEST}: "${pattern}" matches no file`)
    for (const f of matched) if (!exclude.some(x => new Bun.Glob(x).match(f))) out.add(f)
  }

  return [...out].toSorted()
}

/**
 * The plugin's entry points: each hooks module hooks/hooks.json names, and the status line.
 * @param root the repository root
 * @returns repository-relative paths
 */
function entriesOf(root: string): string[] {
  const hooks: unknown = JSON.parse(readFileSync(join(root, 'hooks', 'hooks.json'), 'utf8'))
  const modules = typeof hooks === 'object' && hooks !== null && 'modules' in hooks && Array.isArray(hooks.modules) ? hooks.modules : []

  if (modules.length === 0 || !modules.every(m => typeof m === 'string')) throw new Error('hooks/hooks.json names no hooks module')

  return [...modules.map(m => posix(join('hooks', m))), STATUS_LINE]
}

/**
 * Every file reached by following relative imports (value and type) from the entry points.
 * @param root the repository root
 * @returns repository-relative paths, sorted
 */
export function importClosure(root: string): string[] {
  const seen = new Set<string>()
  const resolveSpec = (from: string, spec: string): string => {
    const base = resolve(root, dirname(from), spec)

    for (const c of [base, `${base}.ts`, `${base}.tsx`, `${base}.d.ts`, join(base, 'index.ts'), join(base, 'index.tsx'), join(base, 'index.d.ts')])
      if (existsSync(c) && statSync(c).isFile()) return posix(relative(root, c))

    throw new Error(`${from} imports "${spec}", which resolves to no file`)
  }
  const walk = (file: string): void => {
    if (seen.has(file)) return
    seen.add(file)
    for (const m of readFileSync(join(root, file), 'utf8').matchAll(/(?:from|import)\s*\(?\s*['"](\.[^'"]+)['"]/g)) walk(resolveSpec(file, m[1] ?? ''))
  }

  for (const entry of entriesOf(root)) walk(entry)

  return [...seen].toSorted()
}

/**
 * What the runtime needs that the manifest leaves out.
 * @param root the repository root
 * @returns the missing paths, empty when the manifest covers the runtime
 */
export function missingFiles(root: string): string[] {
  const set = new Set(runtimeFiles(root))

  return [...REQUIRED, ...importClosure(root)].filter(f => !set.has(f))
}

/**
 * The dist branch's marketplace.json: main's, with each plugin's source the branch's own root.
 * @param main main's marketplace.json text
 * @returns the branch's marketplace.json text
 */
export function distMarketplace(main: string): string {
  const m: unknown = JSON.parse(main)

  if (typeof m !== 'object' || m === null || !('plugins' in m) || !Array.isArray(m.plugins) || m.plugins.length === 0)
    throw new Error('.claude-plugin/marketplace.json lists no plugins')

  const plugins: unknown[] = m.plugins

  return `${JSON.stringify({ ...m, plugins: plugins.map(p => ({ ...(isRecord(p) ? p : {}), source: './' })) }, null, 2)}\n`
}

/**
 * The dist branch's README: what the branch is, and where everything else lives.
 * @param manifest plugin.json's text
 * @returns README.md's text
 */
export function distReadme(manifest: string): string {
  const m: unknown = JSON.parse(manifest)
  const field = (k: string): string => {
    const v = isRecord(m) ? m[k] : undefined

    if (typeof v !== 'string') throw new Error(`.claude-plugin/plugin.json has no "${k}"`)

    return v
  }

  return `# ghostframe ${field('version')}

${field('description')}

This branch is the released plugin and nothing else: the Release workflow builds it from \`main\` at the tag
\`v${field('version')}\` and replaces it on every release. Don't open pull requests against it. Install it from a Claude
Code session with \`/plugin marketplace add tashfiqul-islam/ghostframe#dist\`, then
\`/plugin install ghostframe@ghostframe\`.

The source, the tests, the documentation and the changelog are on \`main\`: ${field('homepage')}
`
}

/**
 * Writes the dist branch's files.
 * @param root the repository root
 * @param out an empty or missing folder
 * @returns the paths written, relative to out
 */
export function build(root: string, out: string): string[] {
  if (existsSync(out) && readdirSync(out).length > 0) throw new Error(`${out} is not empty`)
  const missing = missingFiles(root)

  if (missing.length > 0) throw new Error(`${MANIFEST} leaves out what the runtime imports: ${missing.join(', ')}`)
  const files = runtimeFiles(root)

  for (const f of files) {
    mkdirSync(dirname(join(out, f)), { recursive: true })
    cpSync(join(root, f), join(out, f))
  }
  writeFileSync(join(out, '.claude-plugin', 'marketplace.json'), distMarketplace(readFileSync(join(root, '.claude-plugin', 'marketplace.json'), 'utf8')))
  writeFileSync(join(out, 'README.md'), distReadme(readFileSync(join(root, '.claude-plugin', 'plugin.json'), 'utf8')))

  return [...files, '.claude-plugin/marketplace.json', 'README.md'].toSorted()
}

const fail = (what: string): never => {
  throw new Error(`dist self-test: ${what}`)
}

/** A repository with a two-file runtime, a spec beside it, and the manifest given. */
function fixture(include: string[]): string {
  const root = mkdtempSync(join(tmpdir(), 'gf-dist-'))
  const put = (path: string, text: string): void => {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), text)
  }

  put(MANIFEST, JSON.stringify({ include, exclude: ['**/*.spec.ts'] }))
  put('.claude-plugin/plugin.json', JSON.stringify({ name: 'ghostframe', version: '9.9.9', description: 'd', homepage: 'h' }))
  put('.claude-plugin/marketplace.json', JSON.stringify({ name: 'ghostframe', plugins: [{ name: 'ghostframe', source: { source: 'github', ref: 'dist' } }] }))
  put('hooks/hooks.json', JSON.stringify({ modules: ['./register.tsx'] }))
  put('hooks/register.tsx', "import { a } from './shared/a'\nimport type { T } from '../types'\n")
  put('hooks/shared/a.ts', 'export const a = 1\n')
  put('hooks/shared/a.spec.ts', "import { a } from './a'\n")
  put('statusline/main.ts', "import { r } from './render'\n")
  put('statusline/render.ts', 'export const r = 1\n')
  put('types/index.d.ts', 'export type T = 1\n')

  return root
}

function selfTest(): void {
  const all = [
    '.claude-plugin/plugin.json',
    'hooks/hooks.json',
    'hooks/**/*.ts',
    'hooks/**/*.tsx',
    'statusline/main.ts',
    'statusline/render.ts',
    'types/index.d.ts'
  ]
  const roots: string[] = []
  const at = (include: string[]): string => {
    const root = fixture(include)

    roots.push(root)

    return root
  }

  try {
    const full = at(all)

    if (missingFiles(full).length > 0) fail(`a complete manifest missed ${missingFiles(full).join(', ')}`)
    if (runtimeFiles(full).includes('hooks/shared/a.spec.ts')) fail('a spec file was kept')
    if (missingFiles(at(all.filter(g => g !== 'statusline/render.ts'))).join() !== 'statusline/render.ts') fail("the status line's import was not missed")
    if (missingFiles(at(all.filter(g => g !== 'types/index.d.ts'))).join() !== 'types/index.d.ts') fail('a type-only import was not missed')
    if (missingFiles(at(all.filter(g => g !== 'hooks/hooks.json'))).join() !== 'hooks/hooks.json') fail('hooks.json was not missed')
    try {
      runtimeFiles(at([...all, 'skills/**']))
      fail('a glob that matches nothing passed')
    } catch (error: unknown) {
      if (String(error).includes('self-test')) throw error
    }
    const out = join(full, 'out')
    const written = build(full, out)
    const market: unknown = JSON.parse(readFileSync(join(out, '.claude-plugin', 'marketplace.json'), 'utf8'))

    if (written.includes('hooks/shared/a.spec.ts') || !written.includes('README.md')) fail(`the build wrote ${written.join(', ')}`)
    if (JSON.stringify(market) !== JSON.stringify({ name: 'ghostframe', plugins: [{ name: 'ghostframe', source: './' }] }))
      fail("the branch's marketplace.json is wrong")
    if (readFileSync(join(out, '.claude-plugin', 'plugin.json'), 'utf8') !== readFileSync(join(full, '.claude-plugin', 'plugin.json'), 'utf8'))
      fail('plugin.json was not copied as it is')
    if (!readFileSync(join(out, 'README.md'), 'utf8').startsWith('# ghostframe 9.9.9')) fail("the README doesn't name the version")
    try {
      build(full, out)
      fail('a build into a folder that is not empty passed')
    } catch (error: unknown) {
      if (String(error).includes('self-test')) throw error
    }
  } finally {
    for (const r of roots) rmSync(r, { recursive: true, force: true })
  }
  console.log('dist self-test: ok')
}

const [mode, arg] = process.argv.slice(2)

if (!import.meta.main) {
  // Imported: tools/bench/live.ts installs the built set, and runs no command here.
} else if (mode === '--self-test') {
  selfTest()
} else if (mode === '--check') {
  const missing = missingFiles(REPO)

  if (missing.length > 0) {
    console.error(`dist: ${MANIFEST} leaves out what the runtime imports or reads: ${missing.join(', ')}`)
    process.exit(1)
  }
  console.log(`dist: ${runtimeFiles(REPO).length} runtime files, and the manifest covers every import from ${entriesOf(REPO).join(' and ')}.`)
} else if (mode === '--out' && arg !== undefined) {
  const written = build(REPO, resolve(arg))

  console.log(`dist: wrote ${written.length} files to ${resolve(arg)}`)
} else {
  console.error('usage: bun tools/dist/build.ts --check | --out <dir> | --self-test')
  process.exit(2)
}
