# Releasing

Releases are automated with [release-please](https://github.com/googleapis/release-please). It reads the
conventional commits on `main`, so the PR title you squash-merge decides what the changelog says.

## How a release happens

1. Every push to `main` runs the Release workflow (`.github/workflows/release.yml`).
2. release-please keeps one release PR open, titled `chore(release): ghostframe X.Y.Z`. It bumps `version` in
   `.claude-plugin/plugin.json` and adds the new section to `CHANGELOG.md`.
3. Merging that PR runs the workflow again. It tags the merge commit `vX.Y.Z` and publishes the GitHub Release
   with the same notes.
4. The Dist job then builds the plugin's runtime set from that commit and commits it to the `dist` branch, the
   released plugin alone ([The dist branch](#the-dist-branch)). It tags that `dist` commit `ghostframe--vX.Y.Z`:
   Claude Code resolves a dependency's version range against `<plugin>--v<version>` tags on the repository users
   add, so a plugin that depends on ghostframe can pin a range.

The version lives in one place, `.claude-plugin/plugin.json`. The Cockpit pane reads it for its wordmark, and Claude
Code reads it to decide whether an installed copy is out of date. The marketplace entry has no `version` on purpose:
when both set one, `plugin.json` wins and `claude plugin validate` warns.

release-please writes `plugin.json` back as `JSON.stringify` with two-space indent, one array item per line, and has
no setting to change that. So `.oxfmtrc.json` formats that file with `printWidth: 1`, which gives the same layout,
and a version bump never fails `fmt:check`. `CHANGELOG.md` and `.release-please-manifest.json` are generated whole,
so oxfmt ignores them.

## What goes in the changelog

| Commit type                 | Section     |
| --------------------------- | ----------- |
| `feat`                      | Features    |
| `fix`, `security`, `revert` | Fixes       |
| `perf`                      | Performance |
| `docs`                      | Docs        |
| `refactor`, `test`, `build` | Internal    |
| `chore`, `ci`, `style`      | not shown   |

The section rules are in `release-please-config.json`. To change what a merged PR says in the changelog, add this
block to the PR's description and let the Release workflow run again (a push to `main`, or run it by hand):

```text
BEGIN_COMMIT_OVERRIDE
feat(cockpit): the line the changelog should show
END_COMMIT_OVERRIDE
```

It works only for squash merges, which is all `main` allows.

## See the next release before it happens

```sh
bun run --cwd tools release:dry
```

It runs the release-please CLI (pinned, fetched by `bunx`, not a dependency) in dry-run mode against the `main`
branch on GitHub, with your `gh` login as the token. It prints the version and changelog the next release PR would
have, and changes nothing. Add `--target-branch=<branch>` after `--` to try a pushed branch instead.

## The first release

`release-please-config.json` sets `"release-as": "1.0.0"` so the first release is 1.0.0 whatever the commits say.
After v1.0.0 is published, remove that line in a `chore(release)` PR, or every later release PR proposes 1.0.0 again.

The generated notes are the floor. For 1.0.0, a human summary goes above them: it is ready in
[releases/1.0.0.md](releases/1.0.0.md), with the command that applies it.

## The release app

A PR opened with the workflow's own `GITHUB_TOKEN` starts no workflows, so the release PR would never get the checks
`main` requires. The Release workflow uses a token from a small GitHub App instead. Its two secrets are kept in an
environment named `release` that only `main` can use.

Run the wizard once, from the repository root:

```sh
bash tools/scripts/release-app-wizard.sh
```

It walks you through these steps and does the `gh` parts itself:

1. Create a GitHub App at <https://github.com/settings/apps/new>:
   - any free name, such as `ghostframe-release-<you>`, and the repository URL as its homepage;
   - Webhook: clear **Active**;
   - Repository permissions: **Contents**, **Issues** and **Pull requests** set to **Read and write**. **Metadata**
     becomes **Read-only** by itself. Everything else stays at **No access**;
   - installable **Only on this account**.
2. Copy the app's **Client ID** from its General page.
3. Under **Private keys**, click **Generate a private key**. The browser downloads a `.pem` file.
4. **Install App** → **Install** → **Only select repositories** → `ghostframe`.
5. Create the `release` environment with deployments from `main` only.
6. Store `RELEASE_APP_CLIENT_ID` and `RELEASE_APP_PRIVATE_KEY` in that environment, then delete the `.pem`.

To do it by hand instead, follow the same steps and, for 5 and 6, use **Settings → Environments → New environment**
(`release`, **Deployment branches and tags** → **Selected branches and tags** → `main`) and add the two values as
environment secrets there.

## The dist branch

Users add `tashfiqul-islam/ghostframe#dist`. Claude Code clones a
marketplace whole (`git clone --depth 1`) and copies the plugin's folder into its cache, so installing `main`
downloads the whole repository, docs and tests included, and keeps it twice. `dist` holds only what the plugin
loads: 11 files and 0.95 MB, the hooks module and the status line among them, each bundled into one file.
[plans/install-size.md](plans/install-size.md) has the measurements and the options that were weighed.

- **What goes in.** `bun tools/dist/build.ts --out <dir>` bundles the hooks module `hooks/hooks.json` names
  (`hooks/register.tsx` and everything it imports) into `hooks/register.js` with [rolldown](https://rolldown.rs),
  writes its source map beside it and a `hooks/hooks.json` naming it. It bundles the status line
  (`statusline/main.ts`) into `statusline/statusline.js` the same way, as CommonJS with a `package.json` saying so:
  Node 22.3 to 22.6 read a `.js` file as CommonJS, and a `"type": "module"` above it must not change that.
  `/ghostframe-statusline install` copies the three files, and Bun or Node runs the script ([0030](../decisions/0030-status-line-on-bun-or-node.md)). It copies the files
  [`tools/dist/manifest.json`](../../tools/dist/manifest.json) lists under `include` as they are: `plugin.json`
  (the same `version`), the engine's types and the licence. It writes
  `.claude-plugin/marketplace.json` from `main`'s with the entry's `source` set to `"./"`, and a short
  `README.md`. Claude Code then loads one module instead of 142 files: the plugin's start falls from about 260 ms to about
  80 ms of the engine's time.
- **Why rolldown.** Claude Code checks a hooks module before it loads it: `register`, and every function `$` is
  passed to, must be a function declaration or a top-level `const` bound to one. Bun's and esbuild's bundlers turn
  top-level `const` into `var`, which fails that check; rolldown keeps the source's declarations, so the build
  changes no line it bundles and its source map is rolldown's own.
- **The checks.** The gate's **Check the dist branch** step runs `--self-test`, then `--check`, which fails when a
  bundle parses a file outside the manifest's `bundle` globs (a test, a spec, a dev tool) or `include` leaves out a
  file the engine or the hooks read, then builds the branch and runs `claude plugin validate` on it. `validate` runs the
  engine's own check of the bundle, so a bundle Claude Code would refuse to load fails the gate. The plugin's tests
  run against the built bundle too ([testing.md](testing.md#the-bundle)).
- **How it gets there.** The Dist job mints its own app token with `contents: write` only, after the build, and
  runs `tools/dist/push.ts`: it uploads the files as blobs, makes one commit whose parent is the branch's previous
  head, and moves the branch only if GitHub marks that commit Verified. A commit the app creates through the API with
  no author or committer given is signed by GitHub. A release whose files didn't change writes nothing.
- **`main`'s entry points at it.** `main`'s `marketplace.json` entry is a `github` source for this repository with
  `"ref": "dist"`, so someone who adds the repository without `#dist` still installs the released build (with the
  whole repository cloned as the catalog). An installed copy moves to the `dist` build only when `version` changes.
- **Dry run.** Run the Release workflow by hand from `main` with **dist-branch** set to a name starting
  `dist-dry-run-`. It skips release-please, the tag and the release, builds from `main`'s head, and pushes to that
  branch; the run's summary shows the commit, whether it is Verified, the file count and the size. Delete the branch
  afterwards in the GitHub UI (the dist ruleset doesn't cover it).

## Repository rulesets

`.github/rulesets/` holds the four rulesets as they should be on GitHub, so a change to them is reviewed like code:

- `main.json`: the default branch takes squash merges through a PR only, signed and linear, with Merge gate, Title
  format, Dependency review and Benchmark budgets required; the admin role may bypass it, and no approval is required
  (one maintainer: see [SECURITY.md](../../SECURITY.md#supply-chain));
- `tags.json`: release tags, `v*` and `ghostframe--v*`, can be neither moved nor deleted;
- `dist.json`: `dist` takes signed commits only, and nobody can delete it or force-push it, the release app and
  admins included (it has no bypass);
- `dist-push.json`: only the release app (App ID 5944242, its one bypass actor) can create `dist` or push to it. It
  is a ruleset of its own because a bypass covers every rule in its ruleset, and the app must not escape the rules in
  `dist.json`.

An admin applies them with the GitHub CLI:

```sh
gh api --method PUT repos/tashfiqul-islam/ghostframe/rulesets/27507868 --input .github/rulesets/main.json
gh api --method PUT repos/tashfiqul-islam/ghostframe/rulesets/27507872 --input .github/rulesets/tags.json
gh api --method PUT repos/tashfiqul-islam/ghostframe/rulesets/28332595 --input .github/rulesets/dist.json
gh api --method PUT repos/tashfiqul-islam/ghostframe/rulesets/28332677 --input .github/rulesets/dist-push.json
```
