// The deploy task: `wrangler deploy` with src/site.ts's origin host as the Worker's Custom Domain (`--domain`), so a new
// origin needs no edit here or in wrangler.jsonc. Extra arguments go to wrangler: the deploy-check task adds --dry-run.
import { isPlaceholderOrigin, origin } from '../../src/site'

/** The command that deploys the site to `siteOrigin`'s host, with `extra` passed on to wrangler. A real deploy (no
 * --dry-run) refuses a placeholder origin before wrangler starts. */
export function deployArgs(siteOrigin: string, extra: readonly string[]): string[] {
  if (!extra.includes('--dry-run') && isPlaceholderOrigin(siteOrigin)) {
    throw new Error('the site origin is still a placeholder: set the repository variable SITE_ORIGIN')
  }
  return ['wrangler', 'deploy', '--domain', new URL(siteOrigin).host, ...extra]
}

/** wrangler's environment: a dry run gets no CLOUDFLARE_* variable (any case: Windows names ignore it), so a local dry
 * run never holds the machine's token; the real deploy keeps the secrets CI's deploy step hands it. */
export function childEnv(env: Readonly<Record<string, string | undefined>>, extra: readonly string[]): Record<string, string | undefined> {
  if (!extra.includes('--dry-run')) return { ...env }
  return Object.fromEntries(Object.entries(env).filter(([name]) => !name.toUpperCase().startsWith('CLOUDFLARE_')))
}

/** The task's exit code: wrangler's, or 1 when a signal ended it (no code), so a killed deploy never passes. */
export const exitCodeOf = (code: number | null): number => code ?? 1

if (import.meta.main) {
  const extra = Bun.argv.slice(2)
  const run = Bun.spawnSync(deployArgs(origin, extra), { stdio: ['inherit', 'inherit', 'inherit'], env: childEnv(process.env, extra) })
  process.exit(exitCodeOf(run.exitCode))
}
