# PR 4, the deploy: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the site as an assets-only Cloudflare Worker (ADR 0020). A push to main deploys it from CI once the
site's gates pass on the same commit. After each deploy, the live headers, statuses and content types are checked
with `curl -I`. Nothing deploys until the owner has added the secrets and turned the job on.

**Architecture:** `site/wrangler.jsonc` describes the Worker: `assets.directory` `./dist/`, `not_found_handling`
`404-page` and `html_handling` `auto-trailing-slash`, with no `main`. A spec ties its host to `src/site.ts`. Wrangler
is a site devDependency, run by mise tasks that pin their own Node, as the `fonts` task pins Python.

Pull requests run `wrangler deploy --dry-run` in the Website build job; a dry run makes no API call. A new
`site-deploy` job in `ci.yml` runs only on main. It needs the build and Lighthouse jobs, uses a full-history checkout,
rebuilds the site, proves the rebuild equal to the tested `site-dist` artifact, deploys with the owner's token, then
runs the deployed-site check.

**Tech Stack:** wrangler 4.168.0 (stack.md; Node `>=22.12.0` per its `engines`, read from the npm registry
2026-12-01), Node 24 LTS through mise, Bun 1.4.4, curl, GitHub Actions. Check every version in `site/bun.lock` and
`mise.toml` before you trust it.

**Spec:** [stack.md](../stack.md): Hosting; Delivery and security; Headers; Risk 9; the owner's list, items 2 and 4.
Also:

- ADRs 0020, 0024, 0026, 0027, 0028, 0029 and 0033;
- [research 10](../research/10-cloudflare-delivery-and-security.md): config, limits, caching and the first-deploy
  spikes;
- the existing workflows (`.github/workflows/ci.yml`, `release.yml` for the environment pattern) and `tools/ci/map.ts`;
- Cloudflare's docs, read 2026-12-01:
  - developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/ (the `CLOUDFLARE_API_TOKEN` and
    `CLOUDFLARE_ACCOUNT_ID` secrets, the "Edit Cloudflare Workers" token);
  - /workers/configuration/routing/custom-domains/ (`routes: [{ pattern, custom_domain: true }]`);
  - /workers/wrangler/configuration/ (`workers_dev`, `preview_urls`, assets keys; `main` optional for assets-only);
  - /fundamentals/api/reference/template/ (the template's permissions);
- the workers-sdk source through Context7 (`--dry-run` skips every API call).

## Global Constraints

PR 1's to PR 3's constraints stand. In addition:

- **No deploy during implementation.** No implementer runs `wrangler deploy` without `--dry-run`, `wrangler login`, or
  any Cloudflare API or dashboard action. Those are the owner's (Cloudflare actions are owner-only stops).
- **Owner-only stops.** No implementer creates a secret, variable, GitHub environment, ruleset or branch protection. A
  new job's `permissions:` is `contents: read` only, written as the existing site jobs write it. The owner reviews it
  before merge.
- **No placeholders.** Never commit an account id, zone id, token or invented URL. Owner values are named only as
  placeholders in docs: `<SITE_HOST>`, `<CLOUDFLARE_ACCOUNT_ID>`, `<SITE_ZONE>`, `<ACCOUNT_SUBDOMAIN>`.
- **Actions.** Every action is pinned by full commit hash with its version in a comment, as `ci.yml` pins them. No
  checkout keeps credentials. No new third-party action: wrangler runs from the site's lockfile.
- **Secrets.** They reach one step only, through `env:` on that step. Never `echo`, `env` or `set -x` near them.
  Never print environment variables.
- **The map.** The deploy job is in `tools/ci/map.ts` with `runs: 'never'`, like `release.yml`'s jobs, and its steps
  run through `bun tools/ci/ci.ts step site-deploy <id>`. `bun tools/ci/ci.ts --check` and `mise run lint-actions`
  (actionlint and zizmor) pass.
- **Commits.** Scope `site` for site/, `ci` for workflows and tools/ci.

## Rulings made for this plan

Each is `what · why · evidence · cost if wrong`.

1. The deploy is a job in `ci.yml` (`site-deploy`). It needs `changes`, `site` and `site-lighthouse`, and runs only on
   a push to main or a run dispatched from main. It also needs the repository variable `SITE_DEPLOY == 'on'`. · Only
   inside `ci.yml` can it wait for the gates on the same commit. The variable is the owner's switch, so main never
   goes red before the secrets exist. · `release.yml`'s environment pattern; ADR 0029. · If you want a separate
   workflow, it cannot `needs:` CI.
2. The deploy job checks out full history (`fetch-depth: 0`) and fetches the pending changelog as the build job does.
   It rebuilds with `mise -C site run build`, downloads the `site-dist` artifact into `site/dist-tested/`, and fails
   unless `diff -r site/dist site/dist-tested` is empty. · `lastChanged`, the road to 1.0.0 and the release state need
   git history. The diff proves the deployed bytes are the tested bytes. · `site-data.ts` `lastChanged` throws on a
   shallow clone. · If the build is not reproducible, the job fails, and that is a bug to fix.
3. The job is not added to the Merge gate's `needs` unless `ci.ts --check` requires it. · The gate judges merges; the
   deploy happens after them. · Cost: none.
4. The job has job-level `concurrency: { group: site-deploy, cancel-in-progress: false }`. · Two pushes to main must
   not interleave uploads, and the later one deploys last. · Cost: none.
5. Wrangler is pinned in `site/package.json` (4.168.0, or the newest that passes the repo's release-age rule). It runs
   through mise tasks with task-level `tools = { node = "<24 LTS>" }`. · Wrangler needs Node `>=22.12.0`. The runner's
   default Node is not pinned, and the root `mise.toml` is shared setup that every job installs. · The `fonts` task's
   precedent. · Cost: none.
6. One host. With a custom domain, `workers_dev: false` and `preview_urls: false`. With a `*.workers.dev` origin there
   are no `routes` and `workers_dev: true`. A spec holds `wrangler.jsonc` to `src/site.ts`'s host. · One canonical host
   and no duplicate preview copies. · Custom-domains and configuration docs. · You lose the workers.dev fallback.
7. The deployed-site check (`site/tests/deployed.ts`) calls `curl -sSI` per URL. One `curl -sS -D - -o /dev/null` GET
   reads the encoding and the injected-script scan. A pure `checkDeployed` holds the rules, and a spec tests them. ·
   The owner asked for `curl -I`, and the rules need a test. · Cost: none.
8. A deployed check that fails fails the job; there is no retry loop. If a first deploy's certificate is still
   pending, the owner reruns the job. · Fail fast. · `shortcut:` in the code says so.
9. Firefox and Safari: stack.md does not call for smoke checks. ADR 0033 says "Firefox and Safari are not yet
   verified". So a local, on-demand task `e2e-engines` runs one small spec in Playwright's Firefox and WebKit. It is
   not in `check` and not in CI. Task 5 runs it once and records the result in ADR 0033. · CI's rule is "no browser
   download". · If you want a CI gate, that is one job.
10. Owner steps go in one wizard, `tools/scripts/site-deploy-wizard.sh`, written by the implementer and run by the
    owner. Its precedent is `release-app-wizard.sh`. · Global rule: steps only the owner can do go in one wizard. · Cost:
    none.
11. The origin. `src/site.ts` rejects an RFC 2606 placeholder host (`.example`, `.invalid`, `.test`, `localhost`) with
    `the site origin is still a placeholder: set it in site/src/site.ts`. Task 4 waits for the owner's `<SITE_HOST>`. ·
    The owner's list, item 2. · Until then the build fails, so Task 4 lands last.

## Controller rulings (preflight, 2026-12-02)

These override the text around them. Main changed after this plan was written: the browser tests left the Website
build job (#184), the build now uploads the changelog it read (#189), and the owner has not chosen a host.

- **P1.** The deploy job needs the browser tests too. The `needs` list is `[changes, site, site-e2e, site-lighthouse]`,
  and `if:` also requires `needs.site-e2e.result == 'success'`. · Since #184 the browser tests run in the
  `site-e2e` matrix, not in the build job. · Cost if wrong: none.
- **P2.** The deploy job downloads the build's `site-changelog` artifact into the root. It does not fetch the pending
  changelog itself. · Since #189 the tested site was built from that file, and release-please can move the pending one
  between the two jobs, which would fail the `diff -r` for no real change. · Cost if wrong: none.
- **P3.** The real origin is the owner's repository variable `SITE_ORIGIN`, for example `https://<SITE_HOST>`. Task 4
  does not wait for a host:
  - `src/site.ts` reads `SITE_ORIGIN` when it is set and not empty, and otherwise keeps the workers.dev placeholder,
    so local and pull-request builds work as today.
  - Every website job in `ci.yml` (build, browser tests, Lighthouse, deploy) gets `SITE_ORIGIN: ${{ vars.SITE_ORIGIN }}`
    in its job `env:`. The build, the tests and the deploy's rebuild then agree.
  - The deploy refuses a placeholder origin before it uploads anything. A host that is `localhost` or ends `.example`,
    `.invalid` or `.test` fails with `the site origin is still a placeholder: set the repository variable SITE_ORIGIN`.
  - `wrangler.jsonc` carries no `routes`, with `workers_dev: false` and `preview_urls: false`. The `deploy` task runs
    `wrangler deploy --domain <host of the origin>`; wrangler's `--domain` flag attaches a Custom Domain (workers-sdk
    `deploy/index.ts`). A spec holds the task's command to the origin's host.

  · Why: the owner asked for the real origin to be built and merged now, and the host is theirs. With the variable,
  they set one value beside the secrets, and no code changes. · Evidence: stack.md's owner list item 2 (no domain
  chosen yet). · Cost if wrong: if a workers.dev origin is wanted instead, the deploy task needs a second branch.

- **P4.** The new job's `permissions:` is `contents: read`, as every website job writes it. It adds no permission, so
  merging it is not a workflow-permissions change, and Task 3's "stop for the owner's review" is replaced by the
  controller's whole-branch review. The owner delegated merging PR 4 up to the deploy itself. · Cost if wrong: the
  owner reviews the merged job after the fact.
- **P5.** Pin wrangler and Node to versions older than the repo's three-day release-age rule (`site/bunfig.toml`
  `minimumReleaseAge`), and read each version from the lockfile after installing.

## Review Focus

1. **Before the owner's setup:** with `SITE_DEPLOY` unset, the deploy job is skipped and main stays green. The dry run
   passes on pull requests with no secret. Task 3 asserts the job's `if:` in a map spec, and Task 1 runs the dry run in
   CI.
2. **A rebuild that differs from the tested artifact:** the deploy stops before `wrangler deploy` and names the first
   differing file. Task 3 plants a difference locally (a changed file in `dist-tested`) and shows the step fail.
3. **Headers the edge rewrites:**
   - `/index.md` and `/releases/index.md` must answer `text/markdown; charset=utf-8` (wrangler infers types at upload);
   - the CSP must equal the built `_headers` line;
   - the 404 must answer 404;
   - `/releases` must redirect to `/releases/`.

   Task 2's spec covers each rule with a fixture header block.

4. **Scripts the zone injects** (Web Analytics, email obfuscation, Rocket Loader) would break the CSP and Lighthouse
   Best Practices. The deployed check scans `/`'s HTML for any `<script` the build did not write. Task 2 tests it.
5. **Two quick pushes to main:** deploys run one at a time, and the newer commit ends live. Ruling 4; the owner checks
   it on the first week's pushes.

---

### Task 1: Wrangler, its config and the dry run

**Files:**

- Create: `site/wrangler.jsonc`, `site/build/deploy/wrangler.spec.ts`.
- Modify:
  - `site/package.json` and `site/bun.lock` (`wrangler` devDependency);
  - `site/mise.toml` (tasks `deploy-check` and `deploy`, `deploy-check` added to `check` after `links`);
  - `site/.gitignore` (`.wrangler/`, `dist-tested/`);
  - `tools/ci/map.ts` (step `deploy-check` in the `site` job, after `built`);
  - `site/build/checks/tasks.spec.ts`;
  - `.github/workflows/ci.yml` (the matching step).

**Interfaces:**

- Produces `site/wrangler.jsonc`:
  - `name: "ghostframe-site"`;
  - `compatibility_date` set to the implementation date;
  - `assets: { directory: "./dist/", not_found_handling: "404-page", html_handling: "auto-trailing-slash" }`;
  - no `main`;
  - `workers_dev`, `preview_urls` and `routes` per ruling 6;
  - `$schema: "./node_modules/wrangler/config-schema.json"` if that file exists in the installed package.
- Produces the mise tasks:
  - `deploy-check`: `wrangler deploy --dry-run`, depends on `build`;
  - `deploy`: `wrangler deploy`, no `depends` (the job builds first). It is never run locally.
- [ ] **Step 1: Write the failing spec** `wrangler.spec.ts`:
  - "the Worker is assets-only": no `main`, and the three assets values above, literally.
  - "the config serves the origin's host": with a custom host, `routes` is `[{ pattern: <host of origin>, custom_domain: true }]`
    and `workers_dev` and `preview_urls` are `false`. With a `*.workers.dev` origin there are no routes and
    `workers_dev` is `true`.
  - `tasks.spec.ts`: CI's `site` job runs `deploy-check`, as the `check` task does.
- [ ] **Step 2: Run `mise -C site run test`.** Expected: it fails, with no `wrangler.jsonc`.
- [ ] **Step 3: Implement.** Read JSONC with `Bun.JSONC.parse` if Bun 1.4.4 has it; otherwise strip comments with the
      parser wrangler itself exports. Choose one and record it. Run `bun add -d wrangler@<version> --cwd site`.
- [ ] **Step 4: Verify.**
  - Run `mise -C site run deploy-check` with no Cloudflare credentials in the environment. Expected: exit 0 and a
    "dry run" line. If it asks for authentication, stop and report: the plan assumed a dry run makes no API call.
  - Run `mise -C site run test`, `bun tools/ci/ci.ts --check` and `mise run lint-actions`. Expected: all pass.
  - Push and read the Website build job: the new step passes on Linux.
- [ ] **Step 5: Commit.** `feat(site): wrangler config for the assets-only Worker, and a dry run in CI` for site/, and
      `ci(site): dry-run the deploy in the Website build job` for `ci.yml` and `map.ts`.

### Task 2: The deployed-site check

**Files:**

- Create: `site/tests/deployed.ts`, `site/tests/deployed.spec.ts`, `site/tests/fixtures/deployed/*.txt` (captured
  header blocks).
- Modify: `site/mise.toml` (task `deployed`; added to the `test` task's spec list).

**Interfaces:**

- Produces `checkDeployed(responses: ReadonlyMap<string, { status: number; headers: Headers; body?: string }>, built: { csp: string; dist: string }): string[]`,
  with one finding per broken rule, each naming the URL.
- Produces the CLI: `bun tests/deployed.ts <origin>`. The origin defaults to `src/site.ts`'s `origin`. It runs
  `curl -sSI` on every URL below and one GET on `/`, then prints the findings and exits 1 on any.
- The rules, each a spec case:
  - `/`: 200, `text/html`. `Content-Security-Policy` equals the CSP line in `dist/_headers`.
    `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`,
    `Cross-Origin-Opener-Policy: same-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`.
    `Strict-Transport-Security: max-age=31536000`, exactly, with no `includeSubDomains` or `preload` (zone; ADR 0020).
    `Cache-Control: public, max-age=0, must-revalidate`.
  - `/releases`: a 3xx whose `Location` ends `/releases/`. `/releases/`: 200.
  - `/index.md` and `/releases/index.md`: 200, `text/markdown; charset=utf-8`.
  - `/llms.txt` and `/robots.txt`: `text/plain; charset=utf-8`. `/sitemap.xml`: `application/xml`.
    `/releases/feed.xml`: `application/atom+xml; charset=utf-8`.
  - `/does-not-exist/`: 404, `text/html` (ADR 0027). `/404.html`: 200.
  - `/.well-known/ard.json`: 404 (ADR 0028).
  - One `/_astro/*.css` from `dist/`: `Cache-Control: public, max-age=31536000, immutable`. On the GET with
    `Accept-Encoding: zstd, br`, `content-encoding` is `zstd` or `br`.
  - `/`'s HTML holds no `<script` beyond those in `dist/index.html`, and no `cloudflareinsights`, `email-decode` or
    `rocket-loader`.
- [ ] **Step 1: Write the failing spec** `deployed.spec.ts`: one passing fixture set, then one case per rule above,
      where a fixture with that rule broken gives exactly its finding (for example
      `/index.md: content-type is "text/plain", not "text/markdown; charset=utf-8"`).
- [ ] **Step 2: Run `mise -C site run test`.** Expected: it fails, with no module.
- [ ] **Step 3: Implement.** Header names compare case-insensitively. Add a `shortcut:` comment for ruling 8.
- [ ] **Step 4: Verify.** Run `mise -C site run test`. Expected: it passes. Then run `bun tests/deployed.ts
  http://localhost:4400` against `bun tests/serve.ts dist 4400`. Expected: findings for the zone-only rules (HSTS,
      the redirect, compression), and no others. List them in the report, as proof that the check reads real responses.
- [ ] **Step 5: Commit** `feat(site): check the deployed site's headers and statuses with curl -I`.

### Task 3: The deploy job

**Files:**

- Modify:
  - `.github/workflows/ci.yml` (job `site-deploy`);
  - `tools/ci/map.ts` (+ its spec or `--self-test` cases), with a `JOBS` entry `{ workflow: 'ci.yml', job: 'site-deploy', name: 'Website deploy', runs: 'never', why: 'pushes to main once the site gates pass, when the owner has turned it on', steps: [...] }`.
- Create: `docs/decisions/0035-website-deploys-from-ci.md`, plus a row in `docs/decisions/README.md`.

**Interfaces:**

- Consumes: the tasks `build`, `deploy` and `deployed` (Tasks 1 and 2), and the `site-dist` artifact.
- Produces the job:
  - `needs: [changes, site, site-lighthouse]`;
  - `if: github.ref == 'refs/heads/main' && (github.event_name == 'push' || github.event_name == 'workflow_dispatch') && vars.SITE_DEPLOY == 'on' && needs.site.result == 'success' && needs.site-lighthouse.result == 'success'`;
  - `environment: site`, `permissions: contents: read`, ruling 4's `concurrency`, `timeout-minutes: 10`.
- The job's steps, in this order:
  1. Check out code: `fetch-depth: 0`, `persist-credentials: false`.
  2. Fetch the pending changelog: the build job's step, unchanged.
  3. Install the toolchain: `tools: bun`.
  4. Install site packages.
  5. Build the site.
  6. Download the tested build into `site/dist-tested/`.
  7. Compare with the tested build: `diff -r site/dist site/dist-tested`.
  8. Deploy the site: `mise -C site run deploy`, with `env: CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}`
     and `CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}`.
  9. Check the deployed site: `mise -C site run deployed`.
- [ ] **Step 1: Write the failing check.** In `ci.ts --self-test` or the map's spec, as the repo tests other jobs:
      "the deploy job runs only on main, after the site gates, behind SITE_DEPLOY", reading the workflow's `if:`
      literally.
- [ ] **Step 2: Run `bun tools/ci/ci.ts --self-test`.** Expected: it fails.
- [ ] **Step 3: Implement.** Write ADR 0035: the deploy runs from CI on main after the gates, rebuilt and compared with
      the tested artifact, behind the owner's switch. Then plant a difference: copy `dist` to `dist-tested`, change one
      byte in `dist-tested/index.html`, and run the compare command locally. Expected: it fails, naming the file.
- [ ] **Step 4: Verify.** Run `bun tools/ci/ci.ts --self-test`, `bun tools/ci/ci.ts --check` and `mise run lint-actions`.
      Expected: all pass, with no zizmor finding. A finding about secrets outside an environment means the
      `environment:` line is missing. Push: the job shows as skipped on the pull request.
- [ ] **Step 5: Commit.** `ci(site): deploy the site from main after its gates, behind the owner's switch` for the
      workflow and map; `docs(site): ADR 0035, the site deploys from CI` for the ADR. **Stop here** for the owner to
      review the job's `permissions:`, `environment:` and secret names before merge.

### Task 4: The real origin (waits for the owner's host)

**Files:**

- Modify: `site/src/site.ts` (+ `site.spec.ts`), `site/wrangler.jsonc`.

**Interfaces:**

- Produces: `siteOrigin(value)` also throws `the site origin is still a placeholder: set it in site/src/site.ts` for a
  host that is `localhost` or ends `.example`, `.invalid` or `.test`. `ORIGIN` becomes `https://<SITE_HOST>`, the
  owner's value.
- [ ] **Step 0: Stop until the controller gives `<SITE_HOST>`** (owner's list item 2). Do not guess one, and do not use
      a workers.dev name you have not been given.
- [ ] **Step 1: Write the failing spec** in `site.spec.ts`: `siteOrigin('https://ghostframe.example.workers.dev')`
      throws the placeholder message, and `siteOrigin('https://a.example')` too. Then `wrangler.spec.ts` (Task 1),
      unchanged, fails until `wrangler.jsonc` follows the new host.
- [ ] **Step 2: Run `mise -C site run test`.** Expected: it fails.
- [ ] **Step 3: Implement.** Set `ORIGIN`, and set `wrangler.jsonc` per ruling 6.
- [ ] **Step 4: Verify.** Run `mise -C site run check`. Expected: exit 0. Canonical links, OG and X tags, `robots.txt`,
      the sitemap, the feed and `llms.txt` all read the new origin, because they read `origin`. Grep `dist/` for
      `example.workers.dev`: no match.
- [ ] **Step 5: Commit** `feat(site): the site's real origin`.

### Task 5: Firefox and Safari, once

**Files:**

- Create: `site/tests/engines.e2e.ts`.
- Modify:
  - `site/playwright.config.ts` (projects `firefox` and `webkit`, which run only `engines.e2e.ts`; `desktop` and
    `timing` unchanged);
  - `site/tests/playwright-config.spec.ts`;
  - `site/mise.toml` (task `e2e-engines`, not in `check`);
  - `docs/decisions/0033-website-render-path.md` (its Consequences line on Firefox and Safari).
- [ ] **Step 1: Write the test** `engines.e2e.ts`. On every built page:
  - no console error and no CSP violation;
  - each below-fold section's stylesheet has applied before that section is visible (the section's computed
    `font-family` is the site's, not the browser default);
  - the 404 answers 404.
  - `playwright-config.spec.ts`: the `desktop` project never runs `engines.e2e.ts`, and `firefox` and `webkit` run only
    it.
- [ ] **Step 2: Run `mise -C site run test`.** Expected: the config spec fails.
- [ ] **Step 3: Implement.** The task runs `playwright install firefox webkit`, then
      `playwright test --project=firefox --project=webkit`. The browser download is local only; CI never runs it.
- [ ] **Step 4: Verify.** Run `mise -C site run e2e-engines`. Expected: both pass. If one fails, report the failure and
      do not change the render path; the render path is a decision for the controller. Update ADR 0033's line to the
      result and the date.
- [ ] **Step 5: Commit** `test(site): Firefox and Safari load every page under the render path`.

### Task 6: Docs, the wizard and the owner's runbook

**Files:**

- Create: `tools/scripts/site-deploy-wizard.sh`.
- Modify:
  - `site/README.md` (deploy: what CI does, the dry run, the deployed check);
  - `site/AGENTS.md` (`deploy-check`, `deployed`, `e2e-engines`; "never run `deploy` locally"; ADRs "0013 to 0035");
  - `docs/design/website/stack.md` ("What the build changed": wrangler and Node pins, the deploy job, the measured
    dry run).
- [ ] **Step 1: Write the wizard.** It walks the owner through "What the owner adds" below, in order. It prints each
      dashboard path and waits. It runs `gh secret set --env site <NAME>` with the value read from a hidden prompt
      (`read -rs`), never echoed or logged. It runs `gh variable set SITE_DEPLOY --body on` only as its last step, after
      a typed confirmation. It never prints an environment variable, and it passes shellcheck.
- [ ] **Step 2: Verify.** Run `mise run lint-docs`, then `shellcheck tools/scripts/site-deploy-wizard.sh`, then
      `bun tools/ci/ci.ts --check` (the map classifies the script). Expected: all pass. Do not run the wizard.
- [ ] **Step 3: Commit** `docs(site): the deploy, the owner's wizard and stack.md`.

After Task 6: the whole-branch review. The owner merges after their review of Task 3, then follows the runbook below.

## What the owner adds

Everything here is the owner's: no agent adds, sees or sets any of it. `tools/scripts/site-deploy-wizard.sh` walks
the same list. Placeholders: `<SITE_HOST>` (the site's hostname, apex or subdomain: your call), `<SITE_ZONE>` (the
Cloudflare zone that holds it), `<CLOUDFLARE_ACCOUNT_ID>` and `<ACCOUNT_SUBDOMAIN>` (only for a workers.dev origin).
Marks: **V** means verified from Cloudflare's docs or source on 2026-12-01; **U** means unverified, so check it in the
dashboard.

### 1. The host

- Choose `<SITE_HOST>`. It goes in the repository variable `SITE_ORIGIN` (section 3), not in the code: no hand-off to
  an implementer, and no code change.
- The zone `<SITE_ZONE>` is active on Cloudflare (its nameservers point there). Cloudflare's docs list "an active
  Cloudflare zone" as a prerequisite. **V**
- `<SITE_HOST>` serves nothing you want to keep. CI runs `wrangler deploy` without a terminal, and wrangler then
  replaces any A, AAAA or CNAME record on the host, and any other Worker's Custom Domain there, without asking
  (`override_existing_dns_record` and `override_existing_origin` in wrangler 4.168.0's `publishCustomDomains`). **V**
  The wizard checks A, AAAA and CNAME records and warns.
- The zone sits in the same account as the Worker. The docs do not require it, but the token below is scoped to one
  account and that zone. **U**

### 2. The API token (Cloudflare dashboard, My Profile or Manage Account, API Tokens, Create Token, Custom token)

- Name: for example `ghostframe-site deploy (GitHub Actions)`.
- Permissions, the minimum for an assets-only Worker on a Custom Domain:
  - Account · **Workers Scripts** · Edit: uploads the Worker and its assets. The Workers domains endpoint accepts
    "Workers Scripts Write". **V**
  - Zone · **Workers Routes** · Edit, on `<SITE_ZONE>` only: the zone permission in the "Edit Cloudflare Workers"
    template, which the Custom Domain needs. **V** that the template holds it; **U** that a Custom Domain needs it
    rather than only Scripts.
  - Only if the first deploy fails with a zone lookup permission error: Zone · **Zone** · Read on `<SITE_ZONE>`, so
    wrangler can resolve the host's zone. **U**
  - Leave out the template's Workers KV Storage, Workers R2 Storage and Workers Tail: the site uses none of them.
- Account resources: include only the account `<CLOUDFLARE_ACCOUNT_ID>`. Zone resources: include only `<SITE_ZONE>`.
- Client IP filtering: none, because GitHub-hosted runners have no fixed address. Expiry: your policy; the wizard
  reminds you to rotate it.

### 3. GitHub (repository Settings)

- Environment **`site`** (Settings, Environments, New environment):
  - Deployment branches and tags: Selected branches, `main` only.
  - Required reviewers: optional, your call. With one, every deploy waits for your approval.
- Environment secrets in `site`:
  - **`CLOUDFLARE_API_TOKEN`**: the token from step 2. The deploy step reads it as `secrets.CLOUDFLARE_API_TOKEN`.
    **V**
  - **`CLOUDFLARE_ACCOUNT_ID`**: `<CLOUDFLARE_ACCOUNT_ID>` (dashboard, Workers & Pages, Account details). The step
    reads it as `secrets.CLOUDFLARE_ACCOUNT_ID`. **V**
- Repository variable **`SITE_ORIGIN`** = `https://<SITE_HOST>` (Settings, Secrets and variables, Actions,
  Variables). It must be a repository variable, not an environment one: every website job builds with it, and an
  environment variable would reach only the deploy job, whose rebuild would then differ from the tested build.
- Repository variable **`SITE_DEPLOY`** = `on`. Set it last: it turns the deploy job on (ruling 1).
- No ruleset or branch protection changes. The Merge gate stays the one required check.

### 4. Zone settings on `<SITE_ZONE>` (before the first deploy; stack.md owner's list item 4)

Dashboard names as Cloudflare's docs gave them on 2026-12-02.

- **AI crawlers allowed** (ADR 0026): Security > Settings, filter Bot traffic, **AI Crawler and Agent access
  policies**: Search, Agent and Training all **Allow**.
- **No managed robots.txt**: **Enable Bot Preference Sync** off (also under AI Crawl Control > Quick Actions).
- **HTTP/3: on** (Speed > Settings > Protocol Optimization).
- **Always Use HTTPS: on** and **HSTS: on** (SSL/TLS > Edge Certificates): max-age 12 months (`31536000`),
  includeSubDomains off, preload off, No-Sniff off (`_headers` already sends `nosniff`) (ADR 0020). The deployed check
  asserts `max-age=31536000` exactly. Both cover every proxied host in the zone, not only `<SITE_HOST>`: Always Use
  HTTPS is "for all subdomains and hosts" **V**; HSTS likewise, by Cloudflare's advice to use a subdomain setup to
  limit it to one host **U**.
- **Nothing that injects a script**, since the CSP blocks it and Lighthouse Best Practices drops:
  - Web Analytics automatic setup: off for `<SITE_HOST>` (ADR 0024);
  - Email Address Obfuscation: off (Security > Settings);
  - Rocket Loader: off (Speed > Settings > Content Optimization);
  - Bot Fight Mode: off (Security > Settings, filter Bot traffic). Its JavaScript detections inject a script under
    `/cdn-cgi/challenge-platform/`, and "cannot be disabled" on their own. **V**

  **U**: whether each applies to Worker static asset responses; the deployed check finds any that does.

### 5. The Custom Domain

- Nothing by hand, and no routes: `wrangler.jsonc` carries none. The deploy runs `wrangler deploy --domain <SITE_HOST>`
  (the host of `SITE_ORIGIN`), which creates the Custom Domain on the first deploy, and Cloudflare "will create DNS
  records and issue necessary certificates". **V** for the docs' wording; **U** that `wrangler deploy` itself creates
  the DNS record (the docs imply it).

### Runbook for the first deploy

1. Merge PR 4. Do steps 1 to 4 (`tools/scripts/site-deploy-wizard.sh` walks them).
2. Set `SITE_DEPLOY=on`. In Actions, run CI on `main` (workflow_dispatch).
3. Watch **Website deploy**. If the deployed check fails only because the certificate is pending, rerun the job once
   it is issued (ruling 8), within 7 days (the artifacts' retention). Rerun only the latest main run: an older one
   stops at the head check. Any other finding is a bug: report it.
4. Check by hand once: `curl -sSI https://<SITE_HOST>/index.md` shows `content-type: text/markdown; charset=utf-8`.

## Couldn't verify

- Whether a Custom Domain needs Zone · Workers Routes · Edit, or Zone · Zone · Read, beyond Account · Workers Scripts
  · Edit.
- The exact dashboard names of the zone settings in section 4.
- Whether the zone features in section 4 inject into Worker static asset responses.
- That `_headers` can override `Content-Type` on Workers static assets (wrangler sets types at upload). The
  controller read workers-sdk's asset worker (`attachCustomHeaders` sets `_headers` rules over the default type); the
  first deploy's check confirms it for `.md` and the feed.
- Settled since: Cloudflare's html-handling docs give a 307 for both `auto-trailing-slash` redirects, and `/404.html`
  redirects to `/404` (the check expects that, and `/404` answers 200). Node 24.22.3 and wrangler 4.168.0 are pinned
  (stack.md, PR 4).
- That `wrangler deploy --dry-run` needs no credentials for this config. The workers-sdk source says a dry run skips
  every API call; Task 1 proves it in CI.
