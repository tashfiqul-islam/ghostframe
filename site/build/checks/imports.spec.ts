// Subpath imports (the "imports" field of package.json, `#build/...`) stand in for tsconfig path aliases only while
// every tool that resolves the site's modules resolves them: Bun, both type checkers and Astro's build. Each fixture
// imports through `#build/tokens/tokens` and is clean, so a tool that stops resolving the alias fails here.
import { describe, expect, test } from 'bun:test'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { build } from 'astro'
import { count } from './fixtures/imports/alias'

const site = join(import.meta.dir, '..', '..')
const fixtures = join(import.meta.dir, 'fixtures', 'imports')
const bin = (name: string) => join(site, 'node_modules', '.bin', process.platform === 'win32' ? `${name}.exe` : name)

const checkers = {
  tsc: (config: string) => [bin('tsc'), '-p', config],
  tsrs: (config: string) => [bin('tsrs'), '-p', config, '--runExternalCode']
}

/** Runs `checker` over `file` alone, with the site's own compiler options; returns its exit code and output. */
function check(checker: keyof typeof checkers, file: string): { code: number; out: string } {
  const dir = mkdtempSync(join(fixtures, '.run-'))
  const config = join(dir, 'tsconfig.json')
  const base = relative(dir, join(site, 'tsconfig.json')).replaceAll('\\', '/')
  const types = relative(dir, join(site, '.astro', 'types.d.ts')).replaceAll('\\', '/')
  writeFileSync(config, JSON.stringify({ extends: base, include: [`../${file}`, types], exclude: [] }))
  const run = Bun.spawnSync(checkers[checker](config), { cwd: site })
  return { code: run.exitCode, out: `${run.stdout.toString()}${run.stderr.toString()}` }
}

describe('a #build/ subpath import', () => {
  test('resolves in Bun', () => {
    expect(count).toBe(2)
  })

  test.each(['tsc', 'tsrs'] as const)('resolves in %s from a .ts file', checker => {
    expect(check(checker, 'alias.ts')).toEqual({ code: 0, out: '' })
  })

  test('resolves in tsrs from an .astro file', () => {
    expect(check('tsrs', 'src/pages/index.astro')).toEqual({ code: 0, out: '' })
  })

  test("resolves in Astro's build from an .astro page", async () => {
    // Outside site/: the site check counts any .mjs under it as hand-written JavaScript.
    const outDir = mkdtempSync(join(tmpdir(), 'site-imports-'))
    // The same tsconfig astro.config.ts names, so Vite never walks up to the repository's own.
    await build({ root: fixtures, outDir, configFile: false, logLevel: 'error', vite: { tsconfig: join(site, 'tsconfig.json') } })
    expect(readFileSync(join(outDir, 'index.html'), 'utf8')).toContain('<p>tokens 2</p>')
  })
})
