// The pre-push gate runs these specs from a git hook, which exports GIT_DIR and its kin. A spec that let them through
// once wrote core.bare and core.worktree into the developer's own repository. Here the io specs run with GIT_DIR, as
// the hook sets it, pointed at a throwaway repository, which must come out byte for byte the same.
import { expect, test } from 'bun:test'
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'

import { specEnv } from './testenv.ts'

/** Every file under `root`, by its relative path, with its bytes. */
const filesOf = (root: string): Record<string, string> =>
  Object.fromEntries(
    readdirSync(root, { recursive: true, withFileTypes: true })
      .filter(e => e.isFile())
      .map(e => {
        const path = join(e.parentPath, e.name)

        return [relative(root, path).replaceAll('\\', '/'), readFileSync(path).toString('base64')]
      })
  )

test('the io specs, run under a git hook`s GIT_DIR, leave that repository`s config and files unchanged', () => {
  const repo = mkdtempSync(join(tmpdir(), 'gf-hook-repo-'))
  // No auto-maintenance: run detached after the commit, it would add and remove a lock file while the files are read.
  const git = (...args: string[]): void => {
    const config = ['user.name=t', 'user.email=t@t', 'commit.gpgsign=false', 'maintenance.auto=false', 'gc.auto=0'].flatMap(c => ['-c', c])
    const r = Bun.spawnSync(['git', '-C', repo, ...config, ...args], {
      stderr: 'pipe',
      env: specEnv()
    })

    if (r.exitCode !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr.toString()}`)
  }

  git('init', '-q', '-b', 'main')
  writeFileSync(join(repo, 'a.txt'), 'one\n')
  git('add', 'a.txt')
  git('commit', '-q', '-m', 'one')
  const config = readFileSync(join(repo, '.git', 'config'), 'utf8')
  const before = filesOf(repo)

  const r = Bun.spawnSync([process.execPath, 'test', './statusline/io.spec.ts'], {
    cwd: join(import.meta.dir, '..'),
    env: { ...specEnv(), GIT_DIR: join(repo, '.git') },
    stdout: 'pipe',
    stderr: 'pipe'
  })

  expect(readFileSync(join(repo, '.git', 'config'), 'utf8')).toBe(config)
  expect(filesOf(repo)).toEqual(before)
  // bun test reports on stderr: shown only when the io specs failed.
  expect(r.exitCode === 0 ? '' : r.stderr.toString()).toBe('')
}, 120_000)
