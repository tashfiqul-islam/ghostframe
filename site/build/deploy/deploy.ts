// The deploy task: `wrangler deploy` with src/site.ts's origin host as the Worker's Custom Domain (`--domain`), so a new
// origin needs no edit here or in wrangler.jsonc. Extra arguments go to wrangler: the deploy-check task adds --dry-run.
import { origin } from '../../src/site'

/** The command that deploys the site to `siteOrigin`'s host, with `extra` passed on to wrangler. */
export const deployArgs = (siteOrigin: string, extra: readonly string[]): string[] => ['wrangler', 'deploy', '--domain', new URL(siteOrigin).host, ...extra]

if (import.meta.main) {
  const run = Bun.spawnSync(deployArgs(origin, Bun.argv.slice(2)), { stdio: ['inherit', 'inherit', 'inherit'] })
  process.exit(run.exitCode)
}
