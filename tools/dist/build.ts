// The dist branch's contents (docs/development/releasing.md, "The dist branch"): the hooks module and the status line,
// each bundled into one file with its source map, the files tools/dist/manifest.json names copied as they are, and a
// marketplace.json and a README written for that branch. Users add the branch (`tashfiqul-islam/ghostframe#dist`), so
// an install downloads the released plugin alone, Claude Code loads one module instead of each file under hooks/, and
// `/ghostframe-statusline install` copies a script that Bun or Node runs instead of building one.
//
//   bun tools/dist/build.ts --check                  every bundled file is a source of its bundle, and the manifest
//                                                    holds what the engine reads (the gate runs this)
//   bun tools/dist/build.ts --out <dir>              writes the branch's files into <dir>, which must be empty or missing
//   bun tools/dist/build.ts --statusline             writes statusline/statusline.js here, for install from a checkout
//   bun tools/dist/build.ts --test                   runs the plugin's tests (claude plugin test) against the built bundle
//   bun tools/dist/build.ts --where <map> <line>[:<column>]
//                                                    the source line a bundle line came from (docs/development/testing.md)
//   bun tools/dist/build.ts --self-test              the build and the check do what they should
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { SourceMap } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, dirname, extname, isAbsolute, join, normalize, relative, resolve } from 'node:path'

import { build as rolldown } from 'rolldown'

import { isRecord } from '../../hooks/shared/calls/fields'

const REPO = join(import.meta.dirname, '..', '..')
const MANIFEST = join('tools', 'dist', 'manifest.json')

/** The status line's entry point, and the script it is bundled into, which `/ghostframe-statusline install` copies. */
const STATUS_LINE = 'statusline/main.ts'
const STATUS_LINE_JS = 'statusline/statusline.js'

/** Files the runtime reads by path rather than by import: the hooks read plugin.json's version, the engine reads the types. */
const REQUIRED = ['.claude-plugin/plugin.json', 'types/index.d.ts']

/** What `claude plugin test` needs beside the built plugin: the tests, and the sources and tools they import. */
const TEST_SUPPORT = ['tests/**', 'hooks/**', 'tools/perf/**', 'tsconfig.json', 'tsconfig.base.json']

type Manifest = { bundle: string[]; include: string[]; exclude: string[] }

const posix = (path: string): string => path.replaceAll('\\', '/')
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every(s => typeof s === 'string')

/**
 * The manifest at a repository root.
 * @param root the repository root
 * @returns the globs a bundled file must match, and the include and exclude globs of the files copied as they are
 */
function manifestOf(root: string): Manifest {
  const m: unknown = JSON.parse(readFileSync(join(root, MANIFEST), 'utf8'))

  if (!isRecord(m) || !strings(m['bundle']) || !strings(m['include']) || !strings(m['exclude']))
    throw new Error(`${MANIFEST} needs "bundle", "include" and "exclude" arrays of globs`)

  return { bundle: m['bundle'], include: m['include'], exclude: m['exclude'] }
}

/**
 * The files copied as they are: every file an include glob matches and no exclude glob does.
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
 * The hooks module hooks/hooks.json names: the bundle's entry point. One module, so the bundle is one file.
 * @param root the repository root
 * @returns its repository-relative path
 */
function hooksEntry(root: string): string {
  const hooks: unknown = JSON.parse(readFileSync(join(root, 'hooks', 'hooks.json'), 'utf8'))
  const modules = isRecord(hooks) && strings(hooks['modules']) ? hooks['modules'] : []

  if (modules.length !== 1) throw new Error(`hooks/hooks.json must name one hooks module to bundle, not ${modules.length}`)

  return posix(join('hooks', modules[0] ?? ''))
}

/**
 * Bundles an entry point with rolldown, which keeps each top-level `const` a `const` and each function declaration a
 * declaration: Claude Code's static check of a hooks module needs `register`, and every function `$` is passed to, to
 * be one or the other (Bun's and esbuild's bundlers turn top-level `const` into `var`). JSX compiles to `h`, the
 * engine's global (.claude-plugin/types/tsconfig.json), and `claude-code` stays an import the engine answers. An
 * import rolldown cannot resolve fails the build.
 * @param root the repository root
 * @param entry the entry point, repository-relative
 * @param file where to write the bundle, with its source map beside it; none to write nothing
 * @param format `esm` for the hooks module, which the engine imports; `cjs` for the status line, which Node 22.3 to
 *   22.6 reads as CommonJS from a `.js` file (they detect no module syntax)
 * @returns every file the bundle parsed, repository-relative, sorted
 */
async function bundle(root: string, entry: string, file?: string, format: 'esm' | 'cjs' = 'esm'): Promise<string[]> {
  const out = file ?? join(root, `${entry}.bundle.js`)
  // Every module the build parsed, kept or shaken out: an import must resolve to a shipped file either way.
  const parsed = new Set<string>()
  const result = await rolldown({
    input: join(root, entry),
    // Each module's header comment names its path from here (`// hooks/cockpit/feature.ts`), never the build machine's.
    cwd: root,
    plugins: [{ name: 'inputs', moduleParsed: info => void parsed.add(info.id) }],
    platform: 'node',
    external: ['claude-code'],
    tsconfig: false,
    transform: { target: 'es2023', jsx: { runtime: 'classic', pragma: 'h', pragmaFrag: 'Fragment' } },
    onwarn: warning => {
      throw new Error(`bundling ${entry}: ${warning.message}`)
    },
    output: {
      file: out,
      format,
      sourcemap: true,
      // The map names each source and leaves its text to main at the release tag: with the text it is 1.0 MB larger.
      sourcemapExcludeSources: true,
      comments: false,
      // Each source as main's path from the map's folder: hooks/register.js.map names `cockpit/feature.ts`.
      sourcemapPathTransform: (source, map) => posix(relative(dirname(join(root, entry)), resolve(dirname(map), source)))
    },
    write: file !== undefined
  })
  if (!result.output.some(o => o.type === 'chunk')) throw new Error(`bundling ${entry} wrote no chunk`)

  return [...parsed]
    .filter(id => isAbsolute(id))
    .map(id => posix(relative(root, id)))
    .toSorted()
}

/**
 * The package.json beside the status line's script, which /ghostframe-statusline install copies with it: Node reads a
 * `.js` file by the nearest package.json above it, and one in a user's home folder that says `"type": "module"` would
 * make it read this CommonJS script as an ES module, which fails.
 */
export const STATUS_LINE_PACKAGE: string = `${JSON.stringify({ type: 'commonjs' })}\n`

/**
 * Writes the status line's script as the dist branch holds it: CommonJS, with its source map and a package.json that
 * says so beside it.
 * @param root the repository root
 * @param file where to write it
 * @returns every file the bundle parsed, repository-relative, sorted
 */
export async function buildStatusline(root: string, file: string): Promise<string[]> {
  const inputs = await bundle(root, STATUS_LINE, file, 'cjs')

  writeFileSync(join(dirname(file), 'package.json'), STATUS_LINE_PACKAGE)

  return inputs
}

/**
 * What the build needs that the manifest leaves out: a file the engine or the hooks read by path.
 * @param root the repository root
 * @returns the missing paths, empty when the manifest covers them
 */
export function missingFiles(root: string): string[] {
  const set = new Set(runtimeFiles(root))

  return REQUIRED.filter(f => !set.has(f))
}

/**
 * The bundled files that are not plugin sources: a hook or the status line importing a test, a spec or a dev tool
 * would ship it.
 * @param root the repository root
 * @param inputs the files a bundle holds
 * @returns those outside the manifest's bundle globs, or inside its exclude globs
 */
export function strayInputs(root: string, inputs: readonly string[]): string[] {
  const { bundle: globs, exclude } = manifestOf(root)

  return inputs.filter(f => !globs.some(g => new Bun.Glob(g).match(f)) || exclude.some(x => new Bun.Glob(x).match(f)))
}

/**
 * Everything the check finds wrong, each as one line.
 * @param root the repository root
 * @returns the problems, empty when there are none
 */
export async function problemsOf(root: string): Promise<string[]> {
  const missing = missingFiles(root)
  const stray = strayInputs(root, [...(await bundle(root, hooksEntry(root))), ...(await bundle(root, STATUS_LINE, undefined, 'cjs'))])

  return [
    ...(missing.length > 0 ? [`${MANIFEST} leaves out what the engine or the hooks read: ${missing.join(', ')}`] : []),
    ...(stray.length > 0 ? [`a bundle holds files that are not plugin sources (${MANIFEST}, "bundle"): ${stray.join(', ')}`] : [])
  ]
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

\`hooks/register.js\` is the hooks module bundled into one file, and \`statusline/statusline.js\` the status line, which
Bun or Node 22.3 and newer run; each \`.map\` beside them maps it back to the source on \`main\`. The source, the tests,
the documentation and the changelog are on \`main\`: ${field('homepage')}
`
}

/**
 * Writes the dist branch's files.
 * @param root the repository root
 * @param out an empty or missing folder
 * @returns the paths written, relative to out
 */
export async function build(root: string, out: string): Promise<string[]> {
  if (existsSync(out) && readdirSync(out).length > 0) throw new Error(`${out} is not empty`)
  const missing = missingFiles(root)

  if (missing.length > 0) throw new Error(`${MANIFEST} leaves out what the engine or the hooks read: ${missing.join(', ')}`)
  const entry = hooksEntry(root)
  const js = `${basename(entry, extname(entry))}.js`
  const stray = strayInputs(root, [...(await bundle(root, entry, join(out, dirname(entry), js))), ...(await buildStatusline(root, join(out, STATUS_LINE_JS)))])

  if (stray.length > 0) throw new Error(`a bundle holds files that are not plugin sources: ${stray.join(', ')}`)
  const files = runtimeFiles(root)

  for (const f of files) {
    mkdirSync(dirname(join(out, f)), { recursive: true })
    cpSync(join(root, f), join(out, f))
  }
  const hooks: unknown = JSON.parse(readFileSync(join(root, 'hooks', 'hooks.json'), 'utf8'))

  writeFileSync(join(out, 'hooks', 'hooks.json'), `${JSON.stringify({ ...(isRecord(hooks) ? hooks : {}), modules: [`./${js}`] })}\n`)
  writeFileSync(join(out, '.claude-plugin', 'marketplace.json'), distMarketplace(readFileSync(join(root, '.claude-plugin', 'marketplace.json'), 'utf8')))
  writeFileSync(join(out, 'README.md'), distReadme(readFileSync(join(root, '.claude-plugin', 'plugin.json'), 'utf8')))
  const bundled = [`hooks/${js}`, `hooks/${js}.map`, 'hooks/hooks.json', STATUS_LINE_JS, `${STATUS_LINE_JS}.map`, 'statusline/package.json']

  return [...files, ...bundled, '.claude-plugin/marketplace.json', 'README.md'].toSorted()
}

/**
 * The source position a bundle position came from, by its source map.
 * @param map the source map file
 * @param line the bundle's line, from 1
 * @param column the bundle's column, from 1
 * @returns the source file (as the map names it, from the map's folder), line and column, each from 1
 */
export function where(map: string, line: number, column: number): { source: string; line: number; column: number } {
  const entry = new SourceMap(JSON.parse(readFileSync(map, 'utf8'))).findEntry(line - 1, column - 1)

  if (!('originalSource' in entry)) throw new Error(`${map} maps nothing at ${line}:${column}`)

  return { source: entry.originalSource, line: entry.originalLine + 1, column: entry.originalColumn + 1 }
}

/** The tracked files, with forward slashes. */
function tracked(root: string): string[] {
  const r = spawnSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' })

  if (r.status !== 0) throw new Error(`git ls-files failed: ${r.stderr}`)

  return r.stdout.split('\0').filter(f => f !== '')
}

/** The line of tests/support/prepush.ts that holds the pre-push flag. */
const PREPUSH_LINE = /^export const IS_PREPUSH: boolean = .*$/m

/**
 * tests/support/prepush.ts as the plugin's test sandbox, which has no environment, should read it: the flag written
 * into the file, true under the pre-push hook and as it is otherwise.
 * @param source the file's text
 * @param isPrepush whether GHOSTFRAME_PREPUSH is set
 * @returns the text for the test folder
 */
export function prepushSupport(source: string, isPrepush: boolean): string {
  if (!PREPUSH_LINE.test(source)) throw new Error('tests/support/prepush.ts has no `export const IS_PREPUSH: boolean = ...` line')

  return isPrepush ? source.replace(PREPUSH_LINE, 'export const IS_PREPUSH: boolean = true') : source
}

/**
 * Runs the plugin's tests against the built bundle: the dist branch's files in a temporary folder, the tests and the
 * sources they import beside them (never over a built file), then `claude plugin test` on that folder.
 * @param root the repository root
 * @returns claude's exit code
 */
async function suite(root: string): Promise<number> {
  const dir = mkdtempSync(join(tmpdir(), 'gf-suite-'))

  try {
    await build(root, dir)
    const support = TEST_SUPPORT.map(g => new Bun.Glob(g))

    for (const f of tracked(root)) {
      if (!support.some(g => g.match(f)) || existsSync(join(dir, f))) continue
      mkdirSync(dirname(join(dir, f)), { recursive: true })
      cpSync(join(root, f), join(dir, f))
    }
    const flag = join(dir, 'tests', 'support', 'prepush.ts')

    writeFileSync(flag, prepushSupport(readFileSync(flag, 'utf8'), process.env['GHOSTFRAME_PREPUSH'] === '1'))
    console.log(`dist: the plugin's tests against ${join(dir, 'hooks', 'register.js')}`)

    return spawnSync('claude', ['plugin', 'test', dir], { stdio: 'inherit', shell: process.platform === 'win32' }).status ?? 1
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const fail = (what: string): never => {
  throw new Error(`dist self-test: ${what}`)
}

/** A repository with a small hooks module, a spec beside it, a status line, and the manifest and hooks module given. */
function fixture(
  include: string[],
  register = "import { a } from './shared/a'\nimport type { T } from '../types'\n",
  main = "import { r } from './render'\nconsole.log(r())\n"
): string {
  const root = mkdtempSync(join(tmpdir(), 'gf-dist-'))
  const put = (path: string, text: string): void => {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), text)
  }

  put(MANIFEST, JSON.stringify({ bundle: ['hooks/**/*.ts', 'hooks/**/*.tsx', 'statusline/*.ts'], include, exclude: ['**/*.spec.ts'] }))
  put('.claude-plugin/plugin.json', JSON.stringify({ name: 'ghostframe', version: '9.9.9', description: 'd', homepage: 'h' }))
  put('.claude-plugin/marketplace.json', JSON.stringify({ name: 'ghostframe', plugins: [{ name: 'ghostframe', source: { source: 'github', ref: 'dist' } }] }))
  put('hooks/hooks.json', JSON.stringify({ modules: ['./register.tsx'] }))
  put('hooks/register.tsx', `${register}\nexport const register = (on: (t: T) => void): void => {\n  on(a())\n}\n`)
  put('hooks/shared/a.ts', "export const a = (): 'a' => 'a'\n")
  put('hooks/shared/a.spec.ts', "import { a } from './a'\n")
  put('statusline/main.ts', main)
  put('statusline/render.ts', "export const r = (): string => 'rendered'\n")
  put('types/index.d.ts', "export type T = 'a'\n")
  put('tools/x.ts', 'export const x = 1\n')

  return root
}

async function selfTest(): Promise<void> {
  const all = ['.claude-plugin/plugin.json', 'types/index.d.ts']
  const roots: string[] = []
  const at = (include: string[], register?: string, main?: string): string => {
    const root = fixture(include, register, main)

    roots.push(root)

    return root
  }

  try {
    const full = at(all)

    if ((await problemsOf(full)).length > 0) fail(`a complete manifest found ${(await problemsOf(full)).join('; ')}`)
    if (missingFiles(at(all.filter(g => g !== 'types/index.d.ts'))).join() !== 'types/index.d.ts') fail('the types were not missed')
    const tooling = at(all, "import { a } from './shared/a'\nimport { x } from '../tools/x'\nimport type { T } from '../types'\nconsole.log(x)\n")

    if (!(await problemsOf(tooling)).some(p => p.endsWith(': tools/x.ts'))) fail('a hook importing a dev tool passed')
    if (!(await problemsOf(at(all, undefined, "import { x } from '../tools/x'\nconsole.log(x)\n"))).some(p => p.endsWith(': tools/x.ts')))
      fail('a status line importing a dev tool passed')
    try {
      runtimeFiles(at([...all, 'skills/**']))
      fail('a glob that matches nothing passed')
    } catch (error: unknown) {
      if (String(error).includes('self-test')) throw error
    }
    const out = join(full, 'out')
    const written = await build(full, out)
    const js = readFileSync(join(out, 'hooks', 'register.js'), 'utf8')
    const market: unknown = JSON.parse(readFileSync(join(out, '.claude-plugin', 'marketplace.json'), 'utf8'))

    if (
      written.join() !==
      '.claude-plugin/marketplace.json,.claude-plugin/plugin.json,README.md,hooks/hooks.json,hooks/register.js,hooks/register.js.map,statusline/package.json,statusline/statusline.js,statusline/statusline.js.map,types/index.d.ts'
    )
      fail(`the build wrote ${written.join(', ')}`)
    if (readFileSync(join(out, 'hooks', 'hooks.json'), 'utf8') !== '{"modules":["./register.js"]}\n') fail("the branch's hooks.json doesn't name the bundle")
    // What the engine's static check needs: top-level const kept, and register exported as a const bound to a function.
    if (!js.includes('const a = () => "a";') || /^var /m.test(js) || !/^const register = /m.test(js) || !/^export \{ register \};$/m.test(js))
      fail(`the bundle lost a top-level const:\n${js}`)
    if (js.includes('a.spec')) fail('the bundle holds a spec')
    // The status line's script runs as it is, on the runtime this runs on.
    const ran = spawnSync(process.execPath, [join(out, STATUS_LINE_JS)], { encoding: 'utf8' })

    if (ran.stdout !== 'rendered\n') fail(`the status line's script printed ${JSON.stringify(ran.stdout)}: ${ran.stderr}`)
    const line = js.split('\n').findIndex(l => l.startsWith('const register')) + 1
    const from = where(join(out, 'hooks', 'register.js.map'), line, 'const '.length + 1)

    if (JSON.stringify(from) !== '{"source":"register.tsx","line":4,"column":14}') fail(`register maps to ${JSON.stringify(from)}`)
    if (JSON.stringify(market) !== JSON.stringify({ name: 'ghostframe', plugins: [{ name: 'ghostframe', source: './' }] }))
      fail("the branch's marketplace.json is wrong")
    if (readFileSync(join(out, '.claude-plugin', 'plugin.json'), 'utf8') !== readFileSync(join(full, '.claude-plugin', 'plugin.json'), 'utf8'))
      fail('plugin.json was not copied as it is')
    if (!readFileSync(join(out, 'README.md'), 'utf8').startsWith('# ghostframe 9.9.9')) fail("the README doesn't name the version")
    try {
      await build(full, out)
      fail('a build into a folder that is not empty passed')
    } catch (error: unknown) {
      if (String(error).includes('self-test')) throw error
    }
  } finally {
    for (const r of roots) rmSync(r, { recursive: true, force: true })
  }
  // The pre-push flag reaches the plugin's test sandbox, which has no environment, as text in its copy of the support file.
  const support = readFileSync(join(import.meta.dir, '..', '..', 'tests', 'support', 'prepush.ts'), 'utf8')

  if (!prepushSupport(support, true).includes('IS_PREPUSH: boolean = true')) fail('the pre-push flag was not written as true')
  if (prepushSupport(support, false) !== support) fail('the support file changed without the pre-push flag')
  try {
    prepushSupport('export const x = 1', true)
    fail('a support file with no flag line passed')
  } catch (error) {
    if (String(error).includes('self-test')) throw error
  }
  console.log('dist self-test: ok')
}

const [mode, arg, at] = process.argv.slice(2)

if (!import.meta.main) {
  // Imported: tools/bench/live.ts installs the built plugin, and runs no command here.
} else if (mode === '--self-test') {
  await selfTest()
} else if (mode === '--check') {
  const problems = await problemsOf(REPO)

  if (problems.length > 0) {
    for (const p of problems) console.error(`dist: ${p}`)
    process.exit(1)
  }
  console.log(
    `dist: ${hooksEntry(REPO)} and ${STATUS_LINE} bundle plugin sources only, and the manifest's ${runtimeFiles(REPO).length} files hold what the engine reads.`
  )
} else if (mode === '--out' && arg !== undefined) {
  const written = await build(REPO, resolve(arg))

  console.log(`dist: wrote ${written.length} files to ${resolve(arg)}`)
} else if (mode === '--statusline') {
  // A source checkout has no prebuilt script for /ghostframe-statusline install to copy: this writes it (git ignores it).
  await buildStatusline(REPO, join(REPO, STATUS_LINE_JS))
  console.log(`dist: wrote ${join(REPO, STATUS_LINE_JS)} and its source map`)
} else if (mode === '--test') {
  process.exit(await suite(REPO))
} else if (mode === '--where' && arg !== undefined && at !== undefined && /^\d+(:\d+)?$/.test(at)) {
  const [line, column] = at.split(':').map(Number)
  const from = where(resolve(arg), line ?? 1, column ?? 1)

  // A bundle sits in its entry point's folder (hooks/, statusline/), as on main, so a source the map names from there
  // is main's path.
  console.log(`${posix(normalize(join(basename(dirname(resolve(arg))), from.source)))}:${from.line}:${from.column}`)
} else {
  console.error('usage: bun tools/dist/build.ts --check | --out <dir> | --statusline | --test | --where <map> <line>[:<column>] | --self-test')
  process.exit(2)
}
