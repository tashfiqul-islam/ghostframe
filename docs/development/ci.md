# What CI runs, and why

A pull request runs only the jobs its files need, and every required check still reports. One TypeScript module
decides: [`tools/ci/map.ts`](../../tools/ci/map.ts). The change-detection job, `mise run ci:plan`, `mise run ci:run`
and the pull request's CI comment all read it; this page explains it and does not restate it.

For an agent, in one line: **run `mise run ci:plan` before pushing; the PR's CI comment says what ran and why.**

## The map

`map.ts` holds three lists:

- **Rules:** paths (`Bun.Glob` patterns) and the areas they touch, each with its reason. The first rule a path matches
  decides, so narrow rules come first. A workflow's own file runs that workflow's jobs, to prove it, and the gate,
  which lints every workflow, but never another workflow's: `ci.yml` runs every CI job and no benchmark,
  `performance.yml` the benchmark and not the tests, `benchmarks.yml` its own benchmarks on the push to main, and the
  others (the title check runs on every pull request anyway; the rest run from main or on a schedule) the gate alone.
  A script a workflow runs belongs to that workflow too: `ci.ts --check` fails when a change to one would not run the
  workflow that calls it. Shared setup (the composite actions, anything a workflow or tool reads such as
  `.github/actionlint.yaml`, `mise.toml`, `hk.pkl`, `package.json`, lockfiles, `tsconfig`, lint and format configs,
  git attributes) and this map itself touch `all`, which runs everything. Repo settings GitHub applies and nothing in
  CI reads (rulesets, `CODEOWNERS`, issue forms, the pull request template, `dependabot.yml`) touch `settings`: their
  JSON and YAML only have to parse and be formatted. A file only the site reads on top of its own checks (README, the
  release notes, the brand art, the compatibility guide) touches `site-input`, which turns on the website's jobs
  alone; code the site reads too (`plugin.json`, `hooks/` and `statusline/`, which its privacy fact scans) touches
  `site` beside its own areas. Before a path leaves
  shared setup, grep the workflows and tools for a reader; the rule's comment says what was checked. A file no rule claims falls to the last rule, `unclassified`, which runs everything too.
- **Decisions:** the yes or no each guard needs (`gate`, `docs`, `settings`, `tests`, `plugin_tests`, `perf`,
  `readme`, `site`), each turned on by its areas and saying what it guards. `all` turns on every one but `docs` and
  `settings`: the Lint, types and format job checks the Markdown and formats the settings itself, so the Docs and links and Repo settings jobs
  run only for a change with no code.
- **Jobs:** every job in every workflow, when it runs on a pull request (a decision, always, or never), and the steps
  CI runs through `ci.ts`.

A push to `main`, a dispatched run and the release-please pull request run everything. The report-only benchmarks
(`benchmarks.yml`) sort a push's own files too: a push that touches no measured path measures nothing, and the
nightly run always measures.

Jobs skip with `if:`, never with a workflow's `on: paths`: a required check that never starts counts as missing and
blocks the merge. The ruleset requires four checks by name:

- **Merge gate** (`CI / Merge gate`), the job at the end of `ci.yml`, which passes only when every job in the
  workflow passed or was skipped and fails on any failure or cancellation;
- **Title format** (`PR / Title format`), which never skips: it lints the title on every open, edit, reopen and push,
  since a skipped required check counts as passing and the title becomes the squash commit release-please reads;
- **Dependency review** (`CI / Dependency review`);
- **Benchmark budgets** (`PERF / Benchmark budgets`), which runs on every pull request and passes at once when nothing
  measured changed.

## Names

Every workflow has a short uppercase tag and every job a 2 to 4 word name in sentence case, so a check reads
`CI / Lint, types and format`: CI, PR, PERF, COMMENT, NIGHTLY, CANARY, RELEASE, SCORECARD. A matrix job's name
comes from a display label in its matrix (`Test suite · Ubuntu`), never the runner image, so an image upgrade never
renames a check; the map lists each matrix job's labels, and `ci:plan` shows a row for each. The job always starts and
skips its steps when not needed, since a matrix job skipped as a whole reports under its unexpanded name. The one
exception is `Website Lighthouse · Mobile` and `· Desktop`:
[ADR 0029](../decisions/0029-website-ci-job-gated-by-the-map.md) gates the website's jobs as a whole, so a change that
leaves the site alone starts no runner for them, and the skipped job shows once under its unexpanded name; only the
Merge gate reads it. Every step has a name: an imperative phrase of 2 to 5 words in sentence case that says what it
does, with no version, SHA, URL, `@` or command in it. A step run through `ci.ts step` has the name its entry in
`map.ts` gives it, which is also what its failure summary prints. `ci.ts --check` fails when a job's name or matrix
labels drift from the map or a step breaks these rules.

## The map checks itself

`bun tools/ci/ci.ts --self-test` (the Lint, types and format job's `ci-map` step) holds every rule to a fixture, a list of changed
files and the decisions they must turn on, and fails on a rule with no fixture. `bun tools/ci/ci.ts --check` fails
when a workflow job is not in the map, when the map names a job or step no workflow has, when a step that runs only
under a decision has an `if:` that does not say so, when the change-detection job or the action lacks a decision's
output, or when a tracked file falls to `unclassified`: it still runs everything, but the map gets its rule instead
of running everything forever.

## Before pushing

```sh
mise run ci:plan                  # what CI will run for this branch against origin/main, and why
mise run ci:run                   # run exactly that here (the Test suite job on this system only)
mise run ci:run -- check tests    # just these jobs, every step
```

`ci:plan` reads the same diff CI does (committed, staged, unstaged and untracked files against the merge base with
`origin/main`) and prints the areas, each file's rule and reason, and every job with its yes or no and its local
command. `ci:run` runs each job's steps from `map.ts`: CI runs each step as `bun tools/ci/ci.ts step <job> <id>`, so
both run the same command. `mise run check` is still the whole local gate.

## What a pull request says

The change-detection job writes the plan to its job summary, and the CI job the result with each job's reason. The
pull request's one comment ([`tools/ci/comment.ts`](../../tools/ci/comment.ts), posted by
[`performance-comment.yml`](../../.github/workflows/performance-comment.yml)) stays small, each block apart:

- a heading with the verdicts: the Merge gate (a failed job with its local command), then the Benchmark budgets'
  counts, the worst rating's mark first (`### ✅ Merge gate passed · 🟡 1 yellow, 33 green`), or `not measured`;
- **Changed:** the areas touched, in plain words (plugin, performance, tools, workflows, docs, README, settings, and
  `shared setup` for a file that runs everything);
- **Ran:** `everything, because a shared file changed` and the file, when one did; else the jobs that ran, and a
  **Skipped:** line when any job skipped;
- **Biggest moves**, a table: the three measures whose pooled mean changed most, and every yellow or red one, red and
  yellow first, then by the size of the change, each with its rating's mark in a column of its own (blank when green),
  its short name (`tools/bench/budgets.ts`, `shortName`), main → PR, the change in whole percent, and the limit;
- a small last line: the full report, the check's time, its runs, and how a measure is rated.

Each run that finishes replaces its own part, and the comment is edited in place, never posted twice. It posts as
the repo's CI app, ghostframe-ci, once its Client ID (`GHOSTFRAME_CI_CLIENT_ID`, a repo variable) and private key
(`GHOSTFRAME_CI_PRIVATE_KEY`, a repo secret) are set: each job that posts mints a token for this repo alone, with
only the permissions it uses (`actions/create-github-app-token`). Until then it posts with Actions' own token. The
budget drift issue does the same.

## Labels

Every pull request is labelled from its title and its files by LABELS
([`labels.yml`](../../.github/workflows/labels.yml), the logic in [`tools/ci/labels.ts`](../../tools/ci/labels.ts)),
with at most four labels, each answering a different question:

| Group          | Labels                                                    | Answers                              | From                                                                                              |
| -------------- | --------------------------------------------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------- |
| type (blue)    | `type: feat`, `type: fix`, … one per commitlint type      | what kind of change                  | the title's type, read by commitlint's own parser and config                                      |
| scope (purple) | `scope: cockpit`, `scope: ci`, … one per commitlint scope | where                                | the title's scope (the first, when it names several)                                              |
| size (grey)    | `size: XS` to `size: XL`                                  | how big                              | the lines added and removed, lockfiles and generated files left out; under 10, 50, 200 and 500    |
| risk (red)     | `breaking`, `needs: maintainer`                           | what to watch, only when one applies | a `!` in the title; for `needs: maintainer`, the paths below, or a Merge Danger that says one-way |

A pull request that is both breaking and needs a maintainer carries both risk labels: the one case of five. The areas a
change touches stay CI's own (`map.ts`) and the PR comment already says what changed, so no label repeats them.

`needs: maintainer` marks only what is costly to get wrong, so it is rare. It goes on a pull request that touches:

- releases: the release-please files, the released manifests in `.claude-plugin/`, and the Dist build (`tools/dist/`;
  the Dist job is a workflow);
- workflows or rulesets: `.github/workflows/`, `.github/actions/`, `.github/rulesets/`, `CODEOWNERS`;
- agent settings or hooks: `.claude/`, `.agents/`, `AGENTS.md`, `CLAUDE.md`;
- security-sensitive code: the path guards (`hooks/shared/url.ts`; `hooks/cockpit/guard.ts`, which decides which files
  Cockpit may read and runs git with a path after `--`; `statusline/io.ts`), the status line's escape stripping
  (`statusline/ansi.ts`), the shell quoting of its settings entry (`hooks/statusline/settings.ts`) and the secret
  detector (`hooks/shared/secret.ts`);

or one whose body's Merge Danger says `**Door:** one-way`. A visual change alone does not get it: the pull request
already has to carry its screenshots. The paths are in the file, under `maintainer`.

The label set is one file, [`.github/labels.yml`](../../.github/labels.yml): each label's name, colour and description,
one colour family per group. The labeller adds and removes only the labels of its groups, and those of a retired group
(`area: `, `door: `), so a label set by hand (`needs-spec`, `ready`, `agent-feedback`, `perf-accepted`) or by a bot
(`dependencies`, `autorelease: pending`, `autorelease: tagged`) stays. It runs when a pull request is opened, edited, reopened, pushed to or marked
ready, and assigns the author when it opens. A bot's pull request (release-please, Dependabot) is skipped: it gets no
labeller label (any it has come off) and no assignee; the bot's own labels stay.

A push to main that changes `.github/labels.yml`, the labeller or the commitlint config syncs the repo's labels to it: each listed label created or updated, a
label of a managed group (by its prefix, such as `type: `) the file no longer lists deleted, and every label of a
retired group deleted. It then labels every open pull request again, so none keeps a label the file dropped.
release-please's two labels, `autorelease: pending` and `autorelease: tagged`, are in the file under `bot`: the sync
creates them and keeps their name, colour and description, but never deletes them, and the labeller never adds or
removes them. GitHub's default labels, the hand-set labels and Dependabot's `dependencies` belong to no group and are
never touched. `bun tools/ci/ci.ts --check`
holds the file to the commitlint config's types and scopes, so a new type or scope fails the check until it has its
label.

Both jobs post as ghostframe-ci, with a token for this repo alone: Pull requests and Issues for the labeller (a pull
request's labels and assignees) and for the sync (the repo's labels, and every open pull request's). Without the app
they do nothing. The labeller runs on `pull_request` (GitHub restricts `pull_request_target` on public repositories by
default), so it starts on title edits, pushes and drafts made ready alike. It checks out main's tools and never the
pull request's head, and reads the pull request from the API, so the token never meets code the pull request wrote.
The workflow file itself is the pull request's, which is why a change to it labels its own pull request. A pull request
from a fork or from Dependabot gets no secrets, so the labeller finds no key, skips every step after the check-out and
labels nothing there.

## Reading a failure

A finding from a linter that speaks GitHub's annotation format (oxlint, actionlint, zizmor) also shows on its line
in the pull request's diff; `map.ts` turns those formats on only on GitHub, so a local run prints plain text. A step
that fails ends its log, and its job's summary, with a short block: the command, the first lines that look
like errors (else the last 20 lines), and how to reproduce it (the step's command, and `mise run ci:run -- <job>`).
The CI section names each failed job with its local command. To read the first errors without paging through the
logs:

```sh
gh pr checks <pr>                       # which check failed, with its run's link
gh run view <run-id> --log-failed       # only the failed steps' logs; the summary block is at the end of each
```

The run id is the number at the end of the run's link, and in the CI section's `gh run view` line.
