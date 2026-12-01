# 0035. The website deploys from CI on main, rebuilt and compared with the tested build

Status: accepted.

## Context

The site ships as an assets-only Cloudflare Worker ([0020](0020-website-on-workers-static-assets.md)). Its gates are CI's
Website build, browser tests and Lighthouse jobs ([0029](0029-website-ci-job-gated-by-the-map.md)). A deploy must ship
what those gates tested, and only after they passed on the same commit.

Only a job inside `ci.yml` can wait for them: a separate workflow cannot `needs:` CI's jobs. The deploy also needs the
owner's Cloudflare token, and until the owner adds it, a deploy job that runs would fail main on every push.

## Decision

- **A `site-deploy` job in `ci.yml`.** It needs the change detection, the Website build, the browser tests and
  Lighthouse. It runs only on a push to main or a run dispatched from main, and only when all three site jobs passed.
- **Behind the owner's switch.** The job also needs the repository variable `SITE_DEPLOY` set to `on`. Until the owner
  sets it, the job is skipped and main stays green.
- **The tested bytes deploy.** The job checks out full history and downloads the changelog the build read (the
  `site-changelog` artifact). It rebuilds the site with `mise -C site run build`, downloads the tested `site-dist`
  artifact into `site/dist-tested/`, and stops unless `diff -rq site/dist site/dist-tested` is empty. The diff names
  each file that differs.
- **Only main's head deploys.** Before the upload, the job fetches `origin/main` and stops unless `GITHUB_SHA` is still
  its head. A rerun of an older run would otherwise replace a newer site with an older one.
- **The origin is one repository variable.** Every website job reads `SITE_ORIGIN` from `vars.SITE_ORIGIN`, and
  `ci.ts --check` holds each of them to it. It must be a repository variable, not an environment one. An environment
  variable reaches only the deploy job, so the rebuild would differ from the tested build, and the compare would stop
  the deploy.
- **The secrets reach one step.** `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` live in the GitHub environment
  `site`, and only the deploy step's `env:` reads them. The job's permissions are `contents: read`.
- **One deploy at a time.** Job-level `concurrency` (`site-deploy`, never cancelled) keeps two pushes from interleaving
  their uploads, and the newer commit deploys last.
- **The live site is checked.** After the deploy, `mise -C site run deployed` checks the statuses, headers and HTML
  with curl. A failure fails the job.
- **Not in the Merge gate.** The gate judges merges, and the deploy happens after them. In
  [`tools/ci/map.ts`](../../tools/ci/map.ts) the job is `runs: 'never'`, as the release jobs are.

## Consequences

- A deploy never ships an untested build. A build that is not reproducible fails the deploy, and that is a bug to fix
  in the build.
- The owner turns the deploy on with one variable, after adding the environment and its secrets. Turning it off is the
  same variable.
- Rerunning a failed deploy job is the only retry: a first deploy whose certificate is still pending is rerun by hand.
  Rerun only the latest main run. An older run stops at the head check. The `site-dist` and `site-changelog` artifacts
  keep 7 days, so a rerun after a late certificate or a late approval still finds them.
