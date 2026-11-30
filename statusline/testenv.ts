// Specs only: the environment for every process a spec starts. A git hook (the pre-push gate) exports GIT_DIR and its
// kin, so a git the specs start, or a status line that starts git, would act on the developer's own repository:
// `git init` there sets its core.bare and core.worktree. Windows names are case-blind, so `Git_Dir` counts too.
const isGit = (name: string): boolean => /^GIT_/i.test(name)

/** `env` (the spec's own by default) with every GIT_* variable removed: pass it as `env` to every spawn. */
export const specEnv = (env: Record<string, string | undefined> = process.env): Record<string, string | undefined> =>
  Object.fromEntries(Object.entries(env).filter(([name]) => !isGit(name)))

// The status line's own code inherits this process's environment when it starts git, so the spec process drops them too.
for (const name of Object.keys(process.env)) if (isGit(name)) delete process.env[name]
