// The type checkers as the checker specs run them (checkers.spec.ts, imports.spec.ts): one checker over one fixture
// file, with the site's own compiler options, in a throwaway tsconfig beside the fixtures that is removed afterwards.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'

const site = join(import.meta.dir, '..', '..')
const bin = (name: string) => join(site, 'node_modules', '.bin', process.platform === 'win32' ? `${name}.exe` : name)

export const checkers = {
  tsc: (config: string) => [bin('tsc'), '-p', config],
  tsrs: (config: string) => [bin('tsrs'), '-p', config, '--runExternalCode']
}

/** Runs `checker` over `file` (relative to `fixtures`) alone; returns its exit code and output. */
export function check(checker: keyof typeof checkers, fixtures: string, file: string): { code: number; out: string } {
  // Inside `fixtures`, so the fixture's own relative imports resolve as they do in place.
  const dir = mkdtempSync(join(fixtures, '.run-'))
  try {
    const config = join(dir, 'tsconfig.json')
    const base = relative(dir, join(site, 'tsconfig.json')).replaceAll('\\', '/')
    const types = relative(dir, join(site, '.astro', 'types.d.ts')).replaceAll('\\', '/')
    writeFileSync(config, JSON.stringify({ extends: base, include: [`../${file}`, types], exclude: [] }))
    const run = Bun.spawnSync(checkers[checker](config), { cwd: site })
    return { code: run.exitCode, out: `${run.stdout.toString()}${run.stderr.toString()}` }
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
  }
}
