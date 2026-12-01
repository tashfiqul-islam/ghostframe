# Testing

## Set up

Tool versions are pinned in `mise.toml` (Bun, hk, actionlint, zizmor, shellcheck, lychee).

```sh
mise run setup      # installs the dev tools in tools/ and the git hooks
```

The dev tools live in `tools/`, not at the plugin root: a `package.json` with a lockfile at the root would make
Claude Code install dependencies on every user's machine.

## The checks

| Command                               | Runs                                                                                 |
| ------------------------------------- | ------------------------------------------------------------------------------------ |
| `bun run --cwd tools test`            | The plugin's tests against the built bundle: [The bundle](#the-bundle).              |
| `bun run --cwd tools test:statusline` | The status line's specs: `bun test ./statusline`, every `statusline/*.spec.ts`.      |
| `bun tools/dist/runtimes.ts`          | The built status line on Bun, and on Node when it is on `PATH` (CI: 22.3.0 and 24).  |
| `bun run --cwd tools typecheck`       | tsrs over the plugin, the tests, the tools and the status line.                      |
| `bun run --cwd tools lint`            | oxlint, type-aware.                                                                  |
| `bun run --cwd tools fmt:check`       | oxfmt.                                                                               |
| `bun run --cwd tools boundaries`      | The import rules in `hooks/README.md`, and that the spec's screens match the tests'. |
| `bun run --cwd tools validate`        | `claude plugin validate .` (CI adds `--strict`, on the pinned oldest Claude Code)    |
| `mise run check`                      | All of the above, plus workflow lint and audit, no-JavaScript, and the docs' links.  |

The plugin's tests run in Claude Code's own harness, so `claude` must be on your `PATH`. The engine's type
declarations come from a local session (`.claude-plugin/types/`, never committed), so the plugin's type-check and the
type-aware lint run locally only; CI runs the syntax lint and type-checks the dev tools.
CI type-checks the plugin against the oldest supported Claude Code through `claude plugin validate --strict`, because
local machines usually run newer releases.

## The bundle

Users load the hooks module as one bundled file, `hooks/register.js` on the `dist` branch
([releasing.md](releasing.md#the-dist-branch)), so the plugin's tests run against that file:
`bun tools/dist/build.ts --test` (`bun run --cwd tools test`, and CI's **Run the plugin tests**) builds the dist
branch into a temporary folder, copies `tests/` and the sources the tests import beside it, and runs
`claude plugin test` there. The tests that import a module from `hooks/` still import its source; the plugin each
test loads is the bundle. `claude plugin test .` still runs the same tests against the source, which is quicker to
iterate on for one file.

A hook that throws reads the same from the bundle as from the source: `ghostframe: Error: <message>`, with no file or
line in either. What names a bundle line is a load error, such as the engine refusing the module
(`hooks/register.js:8843: ...`), or a stack trace in the debug log. To find the source line:

```sh
bun tools/dist/build.ts --out "$TMPDIR/dist"     # the bundle as the release builds it, from this checkout
bun tools/dist/build.ts --where "$TMPDIR/dist/hooks/register.js.map" 8843:7
# hooks/statusline/command.ts:50:14
```

For an installed release, build from its tag (`git switch --detach vX.Y.Z`), or pass the map Claude Code installed:
`~/.claude/plugins/cache/ghostframe/ghostframe/<version>/hooks/register.js.map`. The map names each source by its
path on `main` and leaves out the source text, so read the file at the release's tag. Each module in the bundle also
starts with a comment naming its source (`// hooks/cockpit/version.ts`), so a search back from the line finds it.

## Where tests go

`tests/` mirrors `hooks/`: a test lives at the path of the module it covers. [tests/README.md](../../tests/README.md)
has the layout and the helpers. The engine fills the manifest's option defaults into every test, so Cockpit is on in a
test unless it passes `OFF` (`{ options: { cockpit: false } }`) from `tests/support/cockpit.ts`.

### A test knob: `GHOSTFRAME_REWIND_CHECK_MS`

The idle pane looks for a rewind at most every 1.5 s of wall clock (`noteRewind`, `hooks/cockpit/log.ts`). The plugin
runs in its own realm, so no test can move its `Date.now` or replace a module's value, and a test of a rewind would wait
1.5 s for each check. `GHOSTFRAME_REWIND_CHECK_MS`, read once at session start, sets that interval for tests: a whole
number of milliseconds, raised to 50 at least, so no draw ever checks on every frame; unset, empty or anything else, it
is 1,500. A test sets it to `50` with `quickRewindChecks(on)` and waits it out with `pastRewindInterval()`
(`tests/support/clock.ts`). It is for tests only: the user docs do not name it.

## Property tests

`tools/properties/` holds property-based tests ([fast-check](https://fast-check.dev/), pinned in `tools/package.json`)
for the code that reads text from outside: the secret detector (`hooks/shared/secret.ts`), failure keys
(`hooks/cockpit/steps/failures.ts`), the status line's command quoting and settings edit
(`hooks/statusline/settings.ts`), the shell-output cleaner and ANSI stripping, and the status line's reading of
Claude Code's JSON; and the chunked lists Cockpit keeps in `$.state` (`hooks/shared/chunks.ts`), read back as a
reload reads them. Each states an invariant over generated input (a wrapped command keys like the unwrapped one, a
plain log line is never hidden, cleaned output holds no control character) and runs a hundred cases in well under a
second: `bun run --cwd tools test:properties`, part of `mise run check` and of the lint job. A failure prints the
smallest input that breaks the invariant and the seed to replay it. They are what OpenSSF Scorecard's Fuzzing check
counts for TypeScript: it looks for a `fast-check` import in a `*.ts` file.

## Temp folders

A spec, self-test or benchmark that makes a temp folder removes it when it is done, a failed test included: a status line
spec takes its folders from `tempDir` (`statusline/testenv.ts`) and removes them with `afterAll(removeTemp)`, a benchmark
from `tempDir` in `tools/bench/temp.ts`, which removes them when the process ends, and anything else with a `finally`.

A run that leaves a `gf-*` or `ghostframe-bench-*` folder behind fails, naming it. Each `bun test` run (a `bunfig.toml`
at the repository root, in `tools/` and in `tools/live/` names `tools/leaks.preload.ts`) and each CI step
(`tools/ci/ci.ts`) gets a temp folder of its own, with `TEMP`, `TMP` and `TMPDIR` pointed at it, and what is left in it
when the run ends is what it leaked. So two runs on one machine (two worktrees' gates, say) never blame each other, and
the machine's own temp folder is never read. `tools/properties/leaks.spec.ts` tests the guard.

The benchmarks keep their reports in `.scratch/` (git ignores it), not in a temp folder: `bench-report.json` from
`tools/bench/run.ts` (unless `--report` says where), `perf/` from `check.ts` (unless `--out` does) and `live.json` from
`live.ts`.

## The spec's screens

`tests/support/screens.ts` is generated from the spec's section 12 by `bun run --cwd tools screens`. The screen tests
feed the renderers each screen's data and compare their rows with it. `boundaries` fails when the file is out of date.

## CI

`.github/workflows/ci.yml` runs **Lint, types and format** on Ubuntu with a pinned, checksum-verified Claude Code, and **Test suite** on
Ubuntu, Windows and macOS: the plugin's tests with the same pinned CLI, the status line's specs, and the built status
line on Bun and on Node 22.3.0 and 24 (`tools/dist/runtimes.ts`). `pr.yml` checks the
PR title against the commit rules. A pull request runs only the jobs its files need, decided by `tools/ci/map.ts`, and
the required **Merge gate** job reports for all of them: [ci.md](ci.md). Run `mise run ci:plan` before pushing.

`.github/workflows/canary.yml` runs every Monday, and by hand, against the **latest** Claude Code on all three systems:
plugin validation, the plugin's tests, the status line's specs, and the live checks' own unit tests. ghostframe draws
through the engine's plugin API, so an engine change should fail there first. When it fails, fix what changed, then
raise `CLAUDE_CODE_VERSION` and its three checksums in `ci.yml` (each from that version's `manifest.json`), and the
same lines in `performance.yml` and `benchmarks.yml`: `tools/scripts/engines.ts --check` fails while they differ.

`.github/actions/claude` installs the CLI for every job: the binary for the runner's platform, checked against the
checksum pinned in `ci.yml`, or for `latest` against the release's own manifest.

## The live checks

The unit tests cannot see what Claude Code actually draws. The [live checks](live-checks.md) drive a real session.
