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

if (import.meta.main) {
  const run = Bun.spawnSync(deployArgs(origin, Bun.argv.slice(2)), { stdio: ['inherit', 'inherit', 'inherit'] })
  process.exit(run.exitCode)
}
