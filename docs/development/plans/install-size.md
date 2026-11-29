# How big a ghostframe install is, and how to make it small before 1.0.0

Status: the owner picked option (d), with the names `ghostframe`, `ghostframe` and `dist`. It is built as
[releasing.md, "The dist branch"](../releasing.md#the-dist-branch) describes; where the build differs from section 8
below, releasing.md is right (the dist rules are two rulesets, `dist.json` and `dist-push.json`, because a bypass
covers every rule in its ruleset). It lands in two steps: the build, the Dist job and the rulesets first; the
switch of the install commands and `main`'s entry to `dist` merges immediately before the first release that builds
`dist`, so nobody is ever pointed at a branch that doesn't exist yet.

Measured on 2026-11-29 with Claude Code 2.1.332 (the current release) and 2.1.329 (the oldest in `engines`,
`>=2.1.329 <2.2.0`), git 2.54.0 on Windows 11, against `main` at `521171e`.

## The answer in short

- **Today an install downloads 9.9 MB and keeps 45.5 MB on disk**: a 27.8 MB marketplace clone (the whole repository
  at depth 1, its `.git` included) plus a 17.8 MB copy of the whole working tree in the plugin cache. The plugin needs
  1.0 MB of it. `docs/` alone is 14.5 MB of the 17.8 MB tree.
- **Claude Code clones the marketplace with `git clone --depth 1`**, never sparse unless the user asks for it, and
  copies the plugin's directory (here the repository root) into the cache. Any new commit on the marketplace's branch
  makes the next update clone the whole marketplace again. A plugin is reinstalled only when its `version` changes.
- **Recommended: option (d), a `dist` branch that the Release workflow builds on each release.** Users type
  `/plugin marketplace add tashfiqul-islam/ghostframe#dist` and `/plugin install ghostframe@ghostframe`. Measured on a
  local copy of that layout: 0.37 MB downloaded, 2.5 MB on disk, and only released code ever reaches a user.
- **Decide before 1.0.0**: the repository and ref users add (`tashfiqul-islam/ghostframe#dist`), the marketplace name
  (`ghostframe`) and the plugin name (`ghostframe`). Everything inside `marketplace.json` can change later.

## How the work was done

The decision criteria came first, and every option is judged on them:

1. Bytes downloaded and bytes kept on disk, at install and at each update.
2. What users type: two short commands or fewer.
3. What happens to people who installed before the change.
4. Whether release-please, `plugin.json`'s `version` and the tags keep working without hand edits.
5. What it costs to maintain, and how hard it is to undo.
6. Whether a user can end up running code that was never released (the pinning question, item E1 of the earlier
   code review).

Each install ran in a throwaway config directory (`CLAUDE_CONFIG_DIR` set to a scratch folder) with `GIT_TRACE` on,
so the git commands below are the ones Claude Code ran, copied from the trace. Disk sizes are apparent bytes
(`du -sb --apparent-size`). Bytes downloaded are the size of the pack git received, which `index-pack --stdin`
stores as it arrives; protocol overhead is not counted.

The layouts that don't exist on GitHub (options b, c and d) were built in scratch repositories and served to Claude
Code through git's `url.<base>.insteadOf` rewrite, because `claude plugin marketplace add` accepts only `owner/repo`,
`https://` and SSH forms (`file://` and `git://` fail with `Invalid marketplace source format`). Their disk sizes are
real. Their download sizes come from the depth-1 pack, which a local clone sends exactly as GitHub would; the one
exception is a partial clone (`--filter`), which a local `file://` clone ignores, so the sparse and `git-subdir`
download sizes were measured against GitHub itself with the same git commands on today's layout.

## 1. What an install downloads and keeps today

`/plugin marketplace add tashfiqul-islam/ghostframe` then `/plugin install ghostframe@ghostframe`, run as
`claude plugin marketplace add` and `claude plugin install` in a fresh config:

| Claude Code | Git command it ran                                                                             | Downloaded  | Marketplace clone                         | Plugin cache             | Total on disk |
| ----------- | ---------------------------------------------------------------------------------------------- | ----------- | ----------------------------------------- | ------------------------ | ------------- |
| 2.1.332     | `git clone --depth 1 --no-recurse-submodules -- git@github.com:tashfiqul-islam/ghostframe.git` | 9,860,387 B | 27,760,131 B (662 files + 9.4 MiB `.git`) | 17,777,009 B (662 files) | 45.5 MB       |
| 2.1.329     | the same                                                                                       | 9,860,387 B | 27,760,131 B                              | 17,777,009 B             | 45.5 MB       |

Both versions behave the same. The marketplace clone lands in `plugins/marketplaces/ghostframe/`; the cache copy in
`plugins/cache/ghostframe/ghostframe/1.0.0/` is the whole working tree without `.git`. `installed_plugins.json`
records `"version": "1.0.0"` and the commit (`gitCommitSha`). `plugin install` ran no git command of its own: it
copied from the clone.

The biggest contributors to the 17.8 MB tree (the cache holds it once, the clone holds it again next to its pack):

| Folder                                      | Bytes     | Files |
| ------------------------------------------- | --------- | ----- |
| `docs/design/`                              | 9,996,204 | 90    |
| of it `docs/design/brand/`                  | 6,891,442 | 35    |
| of it `docs/design/website/`                | 1,464,569 | 43    |
| of it `docs/design/history/`                | 1,038,984 | 5     |
| `docs/assets/` (README art, demo, captures) | 4,302,013 | 82    |
| `tests/`                                    | 1,346,834 | 173   |
| `hooks/` (the plugin)                       | 931,620   | 143   |
| `tools/`                                    | 768,908   | 71    |
| `statusline/`                               | 97,330    | 15    |
| root files                                  | 63,146    | 17    |
| `.github/`                                  | 59,331    | 20    |
| `types/`                                    | 17,445    | 1     |

The largest single files: `docs/design/brand/ghostframe-mascot-4096.png` (2.5 MB), the two 4096 px logos (0.9 MB
each), `docs/design/history/cockpit-v7.md` (0.9 MB), `docs/assets/readme-demo.webp` (0.76 MB). `site/` will add to
this when it lands, as [ADR 0022](../../decisions/0022-website-own-package.md) notes.

Network: 9.9 MB once at install, and 9.9 MB again at every update after `main` moves (section 2).

## 2. How Claude Code fetches and updates plugins

| Behaviour                                                                                                                                                                                                                                                                         | Source                                                                                                                                                                                                                                                                              |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A GitHub marketplace is cloned with `git clone --depth 1 --no-recurse-submodules`, full checkout, no filter.                                                                                                                                                                      | Observed (`GIT_TRACE`, 2.1.332 and 2.1.329). The docs don't say the clone is shallow.                                                                                                                                                                                               |
| `owner/repo` probes `ssh -T git@github.com` and clones over SSH when it works, else HTTPS.                                                                                                                                                                                        | [host-marketplace](https://code.claude.com/docs/en/plugins/host-marketplace#grant-access-to-a-private-marketplace); observed ("Cloning via SSH").                                                                                                                                   |
| `--sparse <paths...>` (the `sparsePaths` field of the user's marketplace source) clones `--depth 1 --filter=blob:none --no-checkout`, then `git sparse-checkout set --cone`. It is set by the user's add command; `marketplace.json` has no field for it.                         | [marketplace-reference](https://code.claude.com/docs/en/plugins/marketplace-reference#fields-by-type): "`sparsePaths` … Array of directories for a sparse checkout … `claude plugin marketplace add --sparse` sets it"; observed.                                                   |
| `owner/repo#ref` clones that branch or tag: `git clone --depth 1 --no-recurse-submodules --branch dist`.                                                                                                                                                                          | [host-marketplace](https://code.claude.com/docs/en/plugins/host-marketplace#host-your-marketplace): "tell users to append `#<ref>`"; observed.                                                                                                                                      |
| A relative-path plugin is copied from the clone into `cache/<marketplace>/<plugin>/<version>/`, and only its own directory: "Files outside the plugin directory aren't copied". With `"source": "./plugin"` the cache held only `plugin/` (150 files, 1.0 MB).                    | [loading](https://code.claude.com/docs/en/plugins/loading#in-place-and-copied-plugins); observed.                                                                                                                                                                                   |
| So a subfolder source shrinks the cache, not the download: the marketplace is still cloned whole.                                                                                                                                                                                 | Observed: option (b) below downloads 9.96 MB, the same as today.                                                                                                                                                                                                                    |
| A `github` or `url` plugin source is a second clone: `git clone --depth 1 --recurse-submodules --shallow-submodules --branch <ref>`.                                                                                                                                              | Observed.                                                                                                                                                                                                                                                                           |
| A `git-subdir` source asks for a partial clone and checks out one folder: `git clone --depth 1 --filter=tree:0 --no-checkout`, then `git sparse-checkout set --cone -- <path>`. Added in 2.1.69.                                                                                  | [marketplace-reference](https://code.claude.com/docs/en/plugins/marketplace-reference#git-subdir-plugin-source): "Over an `https` or SSH URL, Claude Code asks the server for a partial clone"; observed; changelog 2.1.69 "Added plugin source type `git-subdir`".                 |
| `archive` (a zip over HTTPS, optional `sha256`) and `npm` sources exist. `npm` refuses tarball links on github.com, "even when the link is a GitHub release download".                                                                                                            | [marketplace-reference](https://code.claude.com/docs/en/plugins/marketplace-reference#plugin-sources); changelog 2.1.224 "Added `archive` plugin source".                                                                                                                           |
| `marketplace update` runs `git ls-remote <url> HEAD` (or the ref). Unchanged: nothing more. A new commit: a fresh `git clone --depth 1` that replaces the checkout. Never a fetch or pull of changes.                                                                             | Observed (2.1.332). [host-marketplace](https://code.claude.com/docs/en/plugins/host-marketplace#what-background-auto-update-does-with-credentials): "The check finds new commits … Claude Code clones the marketplace again and replaces the existing checkout with the new clone." |
| A plugin is replaced only when its computed version changes, and the version is `plugin.json`'s `version` first, then the entry's, then the commit SHA. A new commit with `version` still `1.0.0` left the cache alone; bumping it to `1.0.1` installed `1.0.1/` beside `1.0.0/`. | [loading](https://code.claude.com/docs/en/plugins/loading#how-claude-code-computes-the-version); observed.                                                                                                                                                                          |
| The old version directory gets `.orphaned_at` and is removed 14 days later.                                                                                                                                                                                                       | [loading](https://code.claude.com/docs/en/plugins/loading#cleanup-of-previous-versions); observed (the marker).                                                                                                                                                                     |
| `claude plugin update` alone runs no git; `claude plugin marketplace update` (or `/plugin install name@marketplace`, which refreshes first) is what fetches.                                                                                                                      | Observed; [loading](https://code.claude.com/docs/en/plugins/loading#when-claude-code-refreshes-a-marketplace-before-an-install).                                                                                                                                                    |
| Background auto-update is off for third-party marketplaces, and `marketplace.json` has no field to turn it on.                                                                                                                                                                    | [host-marketplace](https://code.claude.com/docs/en/plugins/host-marketplace#turn-on-auto-update).                                                                                                                                                                                   |
| A marketplace whose source changed in a user's settings is fetched again from the new source. A marketplace's `name` can't be renamed for users; plugins can, with `renames`.                                                                                                     | [loading](https://code.claude.com/docs/en/plugins/loading#plugins-and-marketplaces-that-arent-on-disk-at-session-start); [host-marketplace](https://code.claude.com/docs/en/plugins/host-marketplace#migrate-users-with-a-renames-map).                                             |
| A dependency range resolves against `<plugin>--v<version>` tags on the repository the entry's source points at; for a relative path, "the marketplace repository".                                                                                                                | [dependencies](https://code.claude.com/docs/en/plugins/dependencies#release-a-plugin-that-others-depend-on).                                                                                                                                                                        |

Nothing documented excludes files from the copy: no `.claudeignore`, no `files` field. What is in the plugin's
directory at the fetched commit is what users get.

## 3. The runtime file set, and the proof

Claude Code loads `.claude-plugin/plugin.json`, which names no components, so it finds `hooks/hooks.json` by
convention. That file names one module, `./register.tsx`. The status line is not a component: the
`/ghostframe-statusline install` command runs `bun build ${root}/statusline/main.ts` (`hooks/statusline/command.ts:126`).
At runtime the hooks read `${root}/.claude-plugin/plugin.json` for the version (`hooks/cockpit/version.ts:17`,
`hooks/shared/engine.ts:42`). `marketplace.json` is read from the marketplace root, never from the plugin.

Following every relative import (value and type) from `hooks/register.tsx` and `statusline/main.ts` reaches 147
files, 982,245 bytes:

- every non-spec `.ts`/`.tsx` under `hooks/` (141 files; none of them is left unreached),
- `statusline/ansi.ts`, `facts.ts`, `io.ts`, `main.ts`, `render.ts` (not `samples.ts`, the specs or the snapshots),
- `types/index.d.ts`.

Add `.claude-plugin/plugin.json`, `hooks/hooks.json`, and `LICENSE` (the MIT notice travels with copies). `README.md`
is optional for Claude Code; `claude plugin validate` asks for one in the plugin folder for the plugin directory
listing ("A README at the repository root also counts for a plugin in a sub-folder"). The set is 150 files,
about 1.0 MB.

How it was proved:

1. A marketplace repository holding only that set under `plugin/`, with `"source": "./plugin"`, passed
   `claude plugin validate` for the marketplace and for the plugin.
2. It was added and installed in a fresh config through an `https://` URL. The cache held exactly the 150 files
   (1,008,484 bytes).
3. The live check ran against that installed copy: `tools/live` with a settings file whose `CLAUDE_CODE_PLUGIN_DIRS`
   names the cache directory, steps 1 to 12 (the prompt-driven suites). Result: 216 pass, 3
   fail, in 11 minutes and 21 prompts. The 3 failures are step 8 at 100 columns ("Timed out after 60s waiting for the
   interrupt") and two checks of step 9 at 200 (no `× 5 still failing` card). Run again on steps 8 and 9, the full
   worktree (today's `main`) failed the same checks, plus step 8 at 200 (17 pass, 4 fail), and the minimal copy failed
   the same 3 (21 pass, 3 fail). So they are open problems on `main` (not investigated here), not missing files. Every check that touched a file outside the runtime set would have
   failed to load at all; none did.
4. The status line was built from the installed copy with the same `bun build` the install command runs. The bundle
   holds the same code as one built from the worktree, and both print byte-identical rows (3,409 bytes) for the same
   input. Step 13 of the live check runs the worktree's `statusline/main.ts` by design, so this stood in for it.

## 4. Pinning (E1)

Today the entry is `"source": "./"`, which takes no `ref` or `sha`, and users add `main`. So:

- A user installing between releases gets `main` as it is that minute, labelled `1.0.0` because `plugin.json` says
  so. Two people on "1.0.0" can run different code.
- A user who already installed stays on their cached copy until `version` changes, whatever lands on `main`
  (observed: a new commit with `1.0.0` left the cache alone).

The choices:

| Pin                                           | What it means                                                                | With release-please                                                                                                                                                                                                                                    |
| --------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Nothing (today)                               | Fresh installs get unreleased `main`; updates arrive only on a version bump. | Works, but the version label lies between releases.                                                                                                                                                                                                    |
| `sha` on the entry                            | Every install gets that commit.                                              | Each release must write the release commit's SHA into `marketplace.json`, which no commit can contain about itself: a second commit to `main` after every release, outside the PR flow. Needs a `github`/`url`/`git-subdir` source, so a second clone. |
| `ref` to a tag                                | Every install gets the tag.                                                  | release-please's `json` updater writes the bare version (`1.0.1`), not `v1.0.1` or `ghostframe--v1.0.1`, so the ref would name a tag that doesn't exist. Needs a non-relative source too.                                                              |
| A branch that moves only on releases (`dist`) | Every install and update gets the last release.                              | No version edits beyond what release-please does now: the Release workflow updates the branch after it tags.                                                                                                                                           |

**Answer: pin by construction, with a release-only branch.** Don't put a `sha` or `ref` on an entry that release-please
would have to rewrite. With option (d), `dist` holds released builds only, `plugin.json`'s `version` (bumped by
release-please) decides when users update, and `main`'s own entry points at `dist` so even people who add `main` get
released code. People who installed earlier keep their copy until the next version, then receive the `dist` build
(observed in the migration test, section 7).

## 5. The options

All sizes measured as described above; "downloaded" is the install, before any update.

|                                | (a) Layout as is                          | (b) Plugin in `plugin/`                                                                                                                                                               | (b') Today, users pass `--sparse`                                                                                                               | (c) Separate marketplace repo                                                                                                      | (d) `dist` branch (recommended)                                                                       |
| ------------------------------ | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Downloaded                     | 9.86 MB                                   | 9.96 MB                                                                                                                                                                               | 0.43 MB                                                                                                                                         | ~0.4 MB (0.4 KB catalog + 0.43 MB partial clone)                                                                                   | 0.37 MB                                                                                               |
| Marketplace clone              | 27.8 MB                                   | 27.8 MB                                                                                                                                                                               | 1.66 MB                                                                                                                                         | 30 KB                                                                                                                              | 1.45 MB                                                                                               |
| Plugin cache                   | 17.8 MB                                   | 1.05 MB                                                                                                                                                                               | 1.11 MB                                                                                                                                         | 1.05 MB                                                                                                                            | 1.03 MB                                                                                               |
| Total on disk                  | 45.5 MB, growing with `docs/` and `site/` | 28.9 MB, growing                                                                                                                                                                      | 2.8 MB                                                                                                                                          | 1.1 MB                                                                                                                             | 2.5 MB                                                                                                |
| Each update after `main` moves | re-clones 9.9 MB                          | re-clones 9.9 MB                                                                                                                                                                      | re-clones the sparse set (not measured)                                                                                                         | re-clones the catalog only when it changes; the plugin is fetched again on a version change (reasoned from the docs, not measured) | re-clones 0.37 MB, and `dist` moves only on releases                                                  |
| What users type                | today's two commands                      | today's two commands                                                                                                                                                                  | `/plugin marketplace add tashfiqul-islam/ghostframe --sparse .claude-plugin hooks statusline types`: long, and frozen into each user's settings | `/plugin marketplace add tashfiqul-islam/ghostframe-marketplace` and `/plugin install ghostframe@ghostframe`                       | `/plugin marketplace add tashfiqul-islam/ghostframe#dist` and `/plugin install ghostframe@ghostframe` |
| Earlier installs               | unchanged                                 | next version installs from `plugin/`                                                                                                                                                  | unchanged                                                                                                                                       | keep `main`; to move, remove and re-add                                                                                            | keep `main`; next version installs the `dist` build through `main`'s entry                            |
| Unreleased code reaches users  | yes                                       | yes                                                                                                                                                                                   | yes                                                                                                                                             | no, if the entry pins `dist` or a tag                                                                                              | no                                                                                                    |
| release-please and tags        | unchanged                                 | `extra-files` path moves to `plugin/.claude-plugin/plugin.json`                                                                                                                       | unchanged                                                                                                                                       | unchanged here; the catalog repo needs no edits if its entry points at `dist`                                                      | unchanged; one new step builds `dist`, `ghostframe--v*` moves to the `dist` commit                    |
| What moves in this repo        | nothing                                   | `hooks/`, `statusline/`, `types/`, `plugin.json` into `plugin/`: every import path in `tests/` and `tools/`, the tsconfigs, `tools/ci/map.ts`, `claude plugin test`, the live harness | nothing                                                                                                                                         | as (d), plus a second repository                                                                                                   | nothing moves; a build script and a workflow step are added                                           |
| Maintenance                    | none, but the size keeps growing          | one large move, then none                                                                                                                                                             | none for us; each user carries a path list that breaks when a runtime folder is added                                                           | a second repo: its settings, rulesets, Scorecard, and the release app installed on it                                              | one script with a test, one workflow step, one ruleset                                                |
| Undo                           | n/a                                       | move back                                                                                                                                                                             | n/a                                                                                                                                             | delete the repo, tell users to re-add                                                                                              | point `main`'s entry back at `./`; stop building `dist`                                               |

Rejected outright:

- **(b') for everyone.** The sparse path list lives in each user's settings. Adding a runtime folder later (say
  `skills/`) would silently leave it out for every existing user.
- **(b) alone.** It shrinks the cache but not the download or the clone, which is the larger half, and it moves 160
  files that every test imports.
- **`archive` from a GitHub release.** The catalog would need the zip's URL and `sha256` written per release, which
  release-please can't compute, and the catalog itself would still be the whole repository unless it moved out too.
- **`npm`.** It needs an npm account and a publish step, and the catalog would still be cloned whole.
- **A slimmer `main` (moving `docs/design/` out).** It helps every clone, contributors' included, but the README art,
  the tests and `site/` stay, and every new heavy file reopens the problem. Worth doing for its own sake, not as the
  fix.

## 6. What locks in at 1.0.0

Must be decided now, because each lives in every user's settings and changing it means every user re-adds:

- **The repository and ref users add**: `tashfiqul-islam/ghostframe#dist`. The ref becomes part of the stored
  marketplace source. A changed source is fetched again, but only for users whose settings carry the new one.
- **The marketplace name**, `ghostframe`: it is the part after `@` in `ghostframe@ghostframe`, in `enabledPlugins`
  and `pluginConfigs` keys. No `renames` exists for marketplaces.
- **The plugin name**, `ghostframe`: `renames` can migrate it, but each user then has to reinstall once ("not cached"
  until `/plugin install` runs again).
- **The `dist` branch name**, if (d) is chosen: deleting or renaming it breaks every install that added `#dist`.

Can wait, because we control them and users pick them up on their next marketplace refresh:

- The source type and path inside each `marketplace.json` (relative, `github`, `git-subdir`).
- The file layout inside `dist`, and whether `main` ever moves the plugin into a subfolder.
- Whether `main` gets slimmer, and whether `site/` commits screenshot baselines.
- Tag placement for dependency ranges.

## 7. Recommendation: option (d)

Why:

- **Smallest download that users don't have to configure**: 0.37 MB instead of 9.86 MB, 2.5 MB on disk instead of
  45.5 MB, and it stays that size whatever `docs/`, `tests/`, `tools/` or `site/` grow to.
- **Updates are cheap and rare**: `dist` moves once per release, so `marketplace update` mostly answers from
  `git ls-remote`, and a re-clone costs 0.37 MB.
- **Only released code reaches users**, which settles E1 without a `sha` that release-please would have to write.
- **Nothing in the repository moves**: tests, tools, the live harness and `claude plugin test` keep today's paths.
- **It degrades well**: someone who types the command without `#dist` still gets the released plugin through
  `main`'s entry; they pay the 28 MB clone, not a broken install.
- **The release app can do it**: it already holds `contents: write` on this repository in the Release workflow.
  GitHub marks a commit verified when the app creates it through the API with no custom author, committer or
  signature ([commit signature verification](https://docs.github.com/en/authentication/managing-commit-signature-verification/about-commit-signature-verification)),
  so `dist` can require signed commits like `main`. Not yet tried with this app.
- **Easy to undo**: point `main`'s entry back at `./` and stop the step; `#dist` users keep working from the last
  build until they re-add.

Against it: the first command gains `#dist`, and `dist` is one more branch whose name is locked in. Option (c) avoids
the suffix but costs a second repository to keep, and it needs the same `dist` build (or the subfolder move) anyway.

Measured end to end on a local copy:

- **Fresh install**: `claude plugin marketplace add <repo>#dist` ran
  `git clone --depth 1 --no-recurse-submodules --branch dist`; 367,550 B downloaded; 1,447,436 B clone;
  1,029,664 B cache (152 files); `installed_plugins.json` records the `dist` commit.
- **Update from today's layout**: a config that had installed today's `main` (27.8 MB clone, 17.8 MB cache) ran
  `marketplace update` after `main`'s entry changed to `{ "source": "url", …, "ref": "dist" }` and `dist` held
  `1.0.1`. Claude Code re-cloned `main`, then cloned `dist` with
  `git clone --depth 1 --recurse-submodules --shallow-submodules --branch dist`, and `plugin update` reported
  `updated from 1.0.0 to 1.0.1`. The new cache is 1,029,664 B; the old `1.0.0/` is marked for removal. The
  marketplace clone stays at `main`'s size until that user re-adds with `#dist`.

## 8. Migration plan for option (d)

One PR, after the owner picks (d) and the names in section 6. Steps in order:

1. **Build script, with a test first.** `tools/dist/build.ts` (shortcut until a second runtime folder exists: the
   file list lives in the script). It copies the runtime set into an output folder: `.claude-plugin/plugin.json`,
   `hooks/**` without `*.spec.*` and `README.md`, the five `statusline/` runtime files, `types/index.d.ts`, `LICENSE`,
   and a short `README.md` whose image links are absolute (the repository README's relative art paths would break on
   `dist`). It writes `.claude-plugin/marketplace.json` from `main`'s with the entry's `source` set to `"./"`. The test
   (`tools/dist/build.spec.ts`) builds into a temp folder and fails if any relative import from `hooks/register.tsx`
   or `statusline/main.ts` resolves outside the output, if a spec file is copied, or if `plugin.json` differs from
   the source. Verify: `bun test` in `tools/`.
2. **CI check.** A job (area `dist` in `tools/ci/map.ts`, paths `hooks/**`, `statusline/**`, `types/**`,
   `.claude-plugin/**`, `tools/dist/**`) runs the build and `claude plugin validate` on the output. Verify:
   `mise run ci:plan` lists the area for a change under `hooks/`.
3. **Release step.** In `.github/workflows/release.yml`, after `Tag the plugin release` and under the same
   `release_created` condition: check out the release SHA, run the build, create a tree and a commit with the app
   token through `gh api` (`git/trees`, `git/commits` with the previous `dist` head as parent, `git/refs/heads/dist`
   update; create the ref on the first run). Then create `ghostframe--v<version>` at the `dist` commit instead of
   the merge commit, so dependency ranges resolve to the built plugin; `v<version>` stays on `main` for release-please.
   Verify: run the workflow by hand on a fork, or `workflow_dispatch` with a dry-run input that builds and prints the
   tree without writing.
4. **Ruleset.** `.github/rulesets/dist.json`: `refs/heads/dist`, rules `deletion`, `non_fast_forward`,
   `required_signatures`, and `update` with the release app as the only bypass actor. Apply it with the existing
   ruleset tooling.
5. **`main`'s entry.** `.claude-plugin/marketplace.json`: `"source": { "source": "github", "repo":
   "tashfiqul-islam/ghostframe", "ref": "dist" }`. Merge this only after the first `dist` build exists, or a fresh
   install of `main` fails. `docs/development/releasing.md` gets the new step and the tag placement.
6. **Words.** The install commands in `README.md` (lines 75 and 160), `docs/guide/install.md`, `SECURITY.md`
   (line 137), `docs/development/releases/1.0.0.md`, and the website's data
   (`docs/design/website/handoff/build/content.ts:126`, `releases.ts:210`, and `site/` when it lands, whose facts
   check compares against the README). `tools/bench/live.ts` installs "as a person's install is", so it builds the
   `dist` folder first. An ADR records the decision.
7. **End-to-end test before 1.0.0 ships**, in throwaway configs only:
   - fresh: `claude plugin marketplace add tashfiqul-islam/ghostframe#dist`, `claude plugin install
     ghostframe@ghostframe`, then the live check (`tools/live`, steps 1 to 13) with `CLAUDE_CODE_PLUGIN_DIRS` on the
     installed cache, and `/ghostframe-statusline install` from it;
   - update: a config installed from today's `main` before the change runs `claude plugin marketplace update
     ghostframe` and `claude plugin update ghostframe@ghostframe` after the first release that builds `dist`, and
     must report the new version with a cache of about 1 MB;
   - without `#dist`: a fresh add of `main` must install the `dist` build.

Order matters at the release: steps 1 to 4 land first; the first release builds `dist`; step 5 and the README
change land after it. If 1.0.0 is that first release, land 1 to 4 before merging release PR #27, and 5 and 6 right
after it publishes.

Undo: revert step 5 (the entry back to `"./"`) and the README; remove the release step. Users who added `#dist`
keep the last build until they remove the marketplace and add `main`; say so in the release notes if it happens.

## Rulings

| What                                                                                                           | Why                                                                                          | Evidence                                                                            | Cost if wrong                                                                                                              |
| -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Download size = the received pack's bytes                                                                      | git stores the pack it receives verbatim; protocol overhead is small                         | `index-pack --stdin` in the trace                                                   | a few percent low                                                                                                          |
| Partial-clone sizes measured on GitHub with today's layout                                                     | a local `file://` clone ignores `--filter` (b-sparse pulled the full 9.7 MiB pack locally)   | GitHub run: 427,832 B                                                               | the moved layout's root files differ slightly                                                                              |
| Live proof loads the installed copy through `CLAUDE_CODE_PLUGIN_DIRS`, not a marketplace in a signed-in config | the harness runs signed in through the real config; adding a marketplace there was ruled out | `tools/live/config.ts`; the cache copy is byte-for-byte what `plugin install` wrote | an install-time step that only a marketplace load runs would be missed; none is documented for a plugin without a lockfile |
| `README.md` kept in the dist set                                                                               | the directory listing check asks for one; costs 20 KB                                        | `claude plugin validate` output                                                     | none                                                                                                                       |
| Recommend `dist` as the branch name                                                                            | the user's own example; short                                                                | none beyond taste                                                                   | a rename later breaks every `#dist` install, so the owner picks                                                            |
