// Runs a command with every GIT_* variable cleared. A git hook exports GIT_DIR, GIT_INDEX_FILE and the like; a spec that
// runs git in a throwaway repository inherits them and acts on the developer's own repository instead (a `git init`
// there writes core.worktree into the shared .git/config). hk.pkl runs each pre-push check through this, so no spec in
// any package (plugin, tools, site) can inherit the hook's GIT_DIR. Windows names are case-blind, so `Git_Dir` counts.
//
//   bun tools/scripts/git-env.ts <command...>   runs the command with git's variables cleared, exits with its code
//   bun tools/scripts/git-env.ts --self-test       every pre-push check goes through this, and it keeps a repo safe
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const PREFIX = 'bun tools/scripts/git-env.ts '

/**
 * The environment without git's variables.
 * @param env the environment to copy
 * @returns a copy with every GIT_* name removed, whatever its case
 */
export function withoutGitEnv(env: Record<string, string | undefined>): Record<string, string | undefined> {
  return Object.fromEntries(Object.entries(env).filter(([name]) => !/^GIT_/i.test(name)))
}

/**
 * The check commands of hk.pkl's pre-push hook.
 * @param pkl hk.pkl's text
 * @returns each `check = "..."` inside the pre-push block, in order
 */
export function prePushChecks(pkl: string): string[] {
  const start = pkl.indexOf('["pre-push"] {')

  if (start < 0) return []
  let depth = 0
  let end = start

  for (let i = pkl.indexOf('{', start); i < pkl.length; i++) {
    if (pkl[i] === '{') depth++
    else if (pkl[i] === '}' && --depth === 0) {
      end = i
      break
    }
  }
  return [...pkl.slice(start, end).matchAll(/check = "(.*)"/g)].map(m => m[1] ?? '')
}

function run(cmd: string[], cwd: string, env: Record<string, string | undefined>): number {
  return Bun.spawnSync(cmd, { cwd, env, stdio: ['ignore', 'ignore', 'ignore'] }).exitCode
}

function fail(what: string): never {
  throw new Error(`git-env self-test: ${what}`)
}

/** A git command that writes a value into the config of the repository at `spec`, or of the one GIT_DIR names. */
const probe = (spec: string): string[] => ['git', '-C', spec, 'config', 'probe.leak', 'yes']

function selfTest(): void {
  const checks = prePushChecks(readFileSync('hk.pkl', 'utf8'))

  if (checks.length === 0) fail('hk.pkl has no pre-push check')
  for (const check of checks) if (!check.startsWith(PREFIX)) fail(`hk.pkl's pre-push check "${check}" does not start with "${PREFIX}"`)

  // A throwaway repository stands in for the developer's own; GIT_DIR points at it, as a hook's does.
  const clean = withoutGitEnv(process.env)
  const victim = mkdtempSync(join(tmpdir(), 'git-env-victim-'))

  if (run(['git', 'init', '-q'], victim, clean) !== 0) fail('git init failed')
  const config = join(victim, '.git', 'config')
  const before = readFileSync(config, 'utf8')
  const hooked = { ...clean, GIT_DIR: join(victim, '.git') }
  // A spec's own throwaway repository, where its git command means to write. With the hook's GIT_DIR, the write lands in
  // the victim's config instead, on every system (the incident's `git init` rewrites core.worktree only on some).
  const specRepo = (): string => {
    const spec = mkdtempSync(join(tmpdir(), 'git-env-spec-'))

    if (run(['git', 'init', '-q'], spec, clean) !== 0) fail('git init failed')
    return spec
  }

  // Each pre-push check's own prefix, run as hk runs it (from the repository root), with the probe as its command.
  for (const check of checks) {
    const prefix = check.slice(0, PREFIX.length).trim().split(' ')

    if (run([...prefix, ...probe(specRepo())], process.cwd(), hooked) !== 0) fail(`"${check}" did not run its command`)
    if (readFileSync(config, 'utf8') !== before) fail(`"${check}" let GIT_DIR reach its command: the repository's config changed`)
  }

  // The probe is sharp: without the prefix, the same command does change the config.
  run(probe(specRepo()), process.cwd(), hooked)
  if (readFileSync(config, 'utf8') === before) fail('the probe did not reach GIT_DIR without the prefix, so it proves nothing')
  console.log('git-env self-test: ok')
}

const args = process.argv.slice(2)

if (args[0] === '--self-test') selfTest()
else if (args.length > 0) {
  process.exit(Bun.spawnSync(args, { env: withoutGitEnv(process.env), stdio: ['inherit', 'inherit', 'inherit'] }).exitCode)
} else {
  console.error('usage: bun tools/scripts/git-env.ts <command...> | --self-test')
  process.exit(2)
}
