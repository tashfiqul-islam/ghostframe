// Specs only: the environment for every process a spec starts. A git hook (the pre-push gate) exports GIT_DIR and its
// kin, so a git the specs start, or a status line that starts git, would act on the developer's own repository:
// `git init` there sets its core.bare and core.worktree. Windows names are case-blind, so `Git_Dir` counts too.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const isGit = (name: string): boolean => /^GIT_/i.test(name)

/** `env` (the spec's own by default) with every GIT_* variable removed: pass it as `env` to every spawn. */
export const specEnv = (env: Record<string, string | undefined> = process.env): Record<string, string | undefined> =>
  Object.fromEntries(Object.entries(env).filter(([name]) => !isGit(name)))

const made: string[] = []

/**
 * A fresh temp folder for a spec, which removes it with `afterAll(removeTemp)`: the folder goes when the file is done,
 * a failed test included. A spec never calls `mkdtempSync` itself, so none is left behind (#139).
 * @param prefix the folder's name up to its random suffix
 * @returns the folder's path
 */
export const tempDir = (prefix: string): string => {
  const dir = mkdtempSync(join(tmpdir(), prefix))

  made.push(dir)

  return dir
}

/** Removes every folder `tempDir` made. */
export const removeTemp = (): void => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true })
}

// The status line's own code inherits this process's environment when it starts git, so the spec process drops them too.
for (const name of Object.keys(process.env)) if (isGit(name)) delete process.env[name]
