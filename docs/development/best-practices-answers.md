# OpenSSF Best Practices: draft answers (passing level)

Draft answers for the [OpenSSF Best Practices badge](https://www.bestpractices.dev/en/criteria/0) passing level, from
what the repository already has. Nothing is registered: the maintainer fills in the form. Each row gives the answer,
the evidence to paste, and **Unmet** or **Your call** where the repository cannot answer yet. Paths are relative to the
repository root; the project's site is the repository, `https://github.com/tashfiqul-islam/ghostframe`.

Answers: **Met**, **Unmet** (not yet; what's missing is said), **N/A** (the criterion allows it, and why), **Your
call** (an attestation only the maintainer can make).

## Still to do before the badge

- `release_notes`, `version_unique`, `version_tags`: no release has shipped yet. The first, v1.0.0, is release-please's
  open pull request; merging it tags `v1.0.0`, publishes the GitHub Release and writes `CHANGELOG.md`.
- `static_analysis_common_vulnerabilities`: met once CodeQL default setup runs (repository settings, Code security).
- `know_secure_design`, `know_common_errors`: the maintainer's own attestation.

## Basics

| Criterion                   | Level     | Answer | Evidence                                                                                                                                                                                                                                                       |
| --------------------------- | --------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `description_good`          | MUST      | Met    | `README.md` opens with what it is and the problem it solves: "See what Claude is doing while it does it. A redesigned chat UI for Claude Code, with every step of the turn on a live timeline, and a status line that shows what your session is costing you." |
| `interact`                  | MUST      | Met    | Obtain: `README.md`, Install section, and `docs/guide/install.md`. Feedback: GitHub Issues with issue forms (`.github/ISSUE_TEMPLATE/`) and Discussions. Contribute: `CONTRIBUTING.md`.                                                                        |
| `contribution`              | MUST      | Met    | `CONTRIBUTING.md`, "Make a change": issue first for anything bigger than a fix, a test, the gate, then a pull request; squash merges only.                                                                                                                     |
| `contribution_requirements` | SHOULD    | Met    | `CONTRIBUTING.md`: test first, one source for each fact, spec and screenshots for visible changes, docs style, `mise run check`, Conventional Commits checked by commitlint; `.github/pull_request_template.md` has the checklist.                             |
| `floss_license`             | MUST      | Met    | MIT (`LICENSE`).                                                                                                                                                                                                                                               |
| `floss_license_osi`         | SUGGESTED | Met    | MIT is OSI-approved.                                                                                                                                                                                                                                           |
| `license_location`          | MUST      | Met    | `LICENSE` at the repository root; GitHub detects it as MIT.                                                                                                                                                                                                    |
| `documentation_basics`      | MUST      | Met    | `README.md`, and `docs/guide/` (install, usage, keys, configuration, compatibility, troubleshooting).                                                                                                                                                          |
| `documentation_interface`   | MUST      | Met    | The user interface and its commands: `docs/guide/usage.md`, `docs/guide/keys.md`, `docs/guide/configuration.md`; the design specs `docs/design/cockpit.md` and `docs/design/statusline.md`.                                                                    |
| `sites_https`               | MUST      | Met    | The repository, releases and issue tracker are on github.com, HTTPS only.                                                                                                                                                                                      |
| `discussion`                | MUST      | Met    | GitHub Issues and Discussions: searchable, linkable by URL, open to anyone with a GitHub account, no proprietary client needed.                                                                                                                                |
| `english`                   | SHOULD    | Met    | All documentation is in English; issues and comments are taken in English.                                                                                                                                                                                     |
| `maintained`                | MUST      | Met    | Commits and merged pull requests every week (`git log`); Scorecard's Maintained check reads low only because the project is new (created within 90 days).                                                                                                      |

## Change control

| Criterion             | Level     | Answer | Evidence                                                                                                                                                                    |
| --------------------- | --------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `repo_public`         | MUST      | Met    | `https://github.com/tashfiqul-islam/ghostframe`.                                                                                                                            |
| `repo_track`          | MUST      | Met    | Git: every change has an author, a date and a signed commit (the `main` ruleset requires signatures).                                                                       |
| `repo_interim`        | MUST      | Met    | Every merged pull request lands on `main` between releases.                                                                                                                 |
| `repo_distributed`    | SUGGESTED | Met    | Git.                                                                                                                                                                        |
| `version_unique`      | MUST      | Unmet  | Will be met by the first release: release-please gives each release a unique version, kept in `.claude-plugin/plugin.json` (`docs/development/releasing.md`).               |
| `version_semver`      | SUGGESTED | Met    | Semantic Versioning, from Conventional Commits (`docs/development/releasing.md`).                                                                                           |
| `version_tags`        | SUGGESTED | Unmet  | Will be met by the first release: each release is tagged `vX.Y.Z` and `ghostframe--vX.Y.Z` (`.github/workflows/release.yml`).                                               |
| `release_notes`       | MUST      | Unmet  | Will be met by the first release: release-please writes each release's notes, grouped by kind, to `CHANGELOG.md` and the GitHub Release (`docs/development/releasing.md`).  |
| `release_notes_vulns` | MUST      | N/A    | No publicly known vulnerability has been fixed. A fix ships as a `security:` commit, which goes under Fixes in the notes, and its advisory carries the CVE (`SECURITY.md`). |

## Reporting

| Criterion                       | Level  | Answer | Evidence                                                                                                                                       |
| ------------------------------- | ------ | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `report_process`                | MUST   | Met    | GitHub Issues with bug and feature forms (`.github/ISSUE_TEMPLATE/bug.yml`, `feature.yml`); linked from `README.md` and `CONTRIBUTING.md`.     |
| `report_tracker`                | SHOULD | Met    | GitHub Issues.                                                                                                                                 |
| `report_responses`              | MUST   | Met    | No bug reports have been filed yet (0 issues); each will be acknowledged. Answer Met with that note, or wait for the first reports.            |
| `enhancement_responses`         | SHOULD | Met    | No enhancement requests yet; the same note.                                                                                                    |
| `report_archive`                | MUST   | Met    | GitHub Issues and Discussions are public and searchable.                                                                                       |
| `vulnerability_report_process`  | MUST   | Met    | `SECURITY.md`, "Report a vulnerability", linked from the repository's Security tab.                                                            |
| `vulnerability_report_private`  | MUST   | Met    | Private vulnerability reporting is on: `SECURITY.md` links the Security tab's "Report a vulnerability" form, readable only by the maintainers. |
| `vulnerability_report_response` | MUST   | N/A    | No vulnerability reports in the last 6 months (0 advisories). `SECURITY.md` commits to triage on the advisory.                                 |

## Quality

| Criterion                     | Level     | Answer | Evidence                                                                                                                                                                                                                                |
| ----------------------------- | --------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `build`                       | MUST      | Met    | The plugin is TypeScript that Claude Code loads as is; the status line is bundled with `bun build`. `mise run setup` then `mise run check` builds and checks everything from source (`CONTRIBUTING.md`, "Set up").                      |
| `build_common_tools`          | SUGGESTED | Met    | Bun, mise, Git.                                                                                                                                                                                                                         |
| `build_floss_tools`           | SHOULD    | Met    | Bun, mise, oxlint, oxfmt, tsrs, actionlint, zizmor, shellcheck, rumdl, lychee are all FLOSS. Claude Code itself, the host the plugin runs in, is not; the plugin's own build needs only the FLOSS tools.                                |
| `test`                        | MUST      | Met    | The plugin's tests (`tests/`, run by `claude plugin test`), the status line's specs (`statusline/*.spec.ts`), property tests (`tools/properties/`); how to run them: `docs/development/testing.md` and `CONTRIBUTING.md`, "The checks". |
| `test_invocation`             | SHOULD    | Met    | `mise run check`, or `bun run --cwd tools test` and the other commands in `CONTRIBUTING.md`.                                                                                                                                            |
| `test_most`                   | SUGGESTED | Met    | About 870 tests over the plugin's sites, rows and keys, every spec screen, and the status line; property tests for every parser of outside input.                                                                                       |
| `test_continuous_integration` | SUGGESTED | Met    | `.github/workflows/ci.yml` runs the tests on Ubuntu, Windows and macOS for every pull request that changes code; `docs/development/ci.md`.                                                                                              |
| `test_policy`                 | MUST      | Met    | `CONTRIBUTING.md`, "Make a change": "Test first. … Write it, watch it fail for the right reason, then make it pass."                                                                                                                    |
| `tests_are_added`             | MUST      | Met    | Recent changes add tests with the code, for example the paste preview and secret detector (`tests/transcript/rows/secret.test.ts`) and the property tests that found an ANSI escape bug (`tools/properties/`).                          |
| `tests_documented_added`      | SUGGESTED | Met    | `CONTRIBUTING.md`'s first-change steps and `.github/pull_request_template.md`.                                                                                                                                                          |
| `warnings`                    | MUST      | Met    | TypeScript in strict mode (`tsconfig.base.json`), type-checked by tsrs; oxlint with `--deny-warnings` (type-aware rules in `mise run check`).                                                                                           |
| `warnings_fixed`              | MUST      | Met    | The lint job fails on any warning, and the `main` ruleset requires it (through Merge gate).                                                                                                                                             |
| `warnings_strict`             | SUGGESTED | Met    | `--deny-warnings`, type-aware lint rules, strict TypeScript.                                                                                                                                                                            |

## Security

| Criterion                        | Level  | Answer    | Evidence                                                                                                                                                                                                     |
| -------------------------------- | ------ | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `know_secure_design`             | MUST   | Your call | Evidence to cite: `SECURITY.md`'s threat model (what runs and where, what it protects, who could attack it, threats and mitigations, supply chain, hardening).                                               |
| `know_common_errors`             | MUST   | Your call | Evidence to cite: injection-safe workflows (zizmor, actionlint), escaped outside text in the PR comment, secrets kept out of previews (`hooks/transcript/rows/secret.ts`), path checks before reading files. |
| `crypto_published`               | MUST   | N/A       | The software implements and calls no cryptography of its own.                                                                                                                                                |
| `crypto_call`                    | SHOULD | N/A       | No cryptography.                                                                                                                                                                                             |
| `crypto_floss`                   | MUST   | N/A       | No cryptography.                                                                                                                                                                                             |
| `crypto_keylength`               | MUST   | N/A       | No cryptography.                                                                                                                                                                                             |
| `crypto_working`                 | MUST   | N/A       | No cryptography.                                                                                                                                                                                             |
| `crypto_weaknesses`              | SHOULD | N/A       | No cryptography.                                                                                                                                                                                             |
| `crypto_pfs`                     | SHOULD | N/A       | No key agreement.                                                                                                                                                                                            |
| `crypto_password_storage`        | MUST   | N/A       | The software stores no passwords.                                                                                                                                                                            |
| `crypto_random`                  | MUST   | N/A       | The software makes no keys or nonces.                                                                                                                                                                        |
| `delivery_mitm`                  | MUST   | Met       | Installed through Claude Code's plugin marketplace from GitHub over HTTPS; source and releases on github.com over HTTPS.                                                                                     |
| `delivery_unsigned`              | MUST   | Met       | No hash is fetched over HTTP. CI downloads Claude Code over HTTPS and checks it against a SHA-256 pinned in the workflow (`.github/actions/claude`).                                                         |
| `vulnerabilities_fixed_60_days`  | MUST   | Met       | No open Dependabot alerts (0); Dependabot security updates and dependency review on every pull request are on.                                                                                               |
| `vulnerabilities_critical_fixed` | SHOULD | Met       | `SECURITY.md`'s process: fix in the advisory's private fork with a test, release, publish the advisory.                                                                                                      |
| `no_leaked_credentials`          | MUST   | Met       | Secret scanning and push protection are on; no credentials are committed (the release app's key is a repository secret, as the bot's will be).                                                               |

## Analysis

| Criterion                                | Level     | Answer | Evidence                                                                                                                                                                                                        |
| ---------------------------------------- | --------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `static_analysis`                        | MUST      | Met    | oxlint (syntax rules in CI, type-aware in `mise run check`), tsrs, actionlint, zizmor and shellcheck run on every pull request that changes code, and before every release (it merges through the same checks). |
| `static_analysis_common_vulnerabilities` | SUGGESTED | Unmet  | zizmor covers workflow injection and token exposure. Met once CodeQL default setup runs: its default suite has the common-vulnerability queries for JavaScript and TypeScript.                                  |
| `static_analysis_fixed`                  | MUST      | N/A    | No medium-or-higher vulnerability has been found by static analysis.                                                                                                                                            |
| `static_analysis_often`                  | SUGGESTED | Met    | On every pull request that changes code, and on every push to `main`.                                                                                                                                           |
| `dynamic_analysis`                       | SUGGESTED | Met    | Property-based tests (fast-check) feed generated input to every parser of outside text on every pull request; the live checks drive a real Claude Code session (`docs/development/live-checks.md`).             |
| `dynamic_analysis_unsafe`                | SUGGESTED | N/A    | TypeScript is memory-safe.                                                                                                                                                                                      |
| `dynamic_analysis_enable_assertions`     | SUGGESTED | Met    | The tests and property tests run with every assertion on; the plugin ships no separate production build that strips them.                                                                                       |
| `dynamic_analysis_fixed`                 | MUST      | N/A    | No medium-or-higher vulnerability has been found by dynamic analysis.                                                                                                                                           |
