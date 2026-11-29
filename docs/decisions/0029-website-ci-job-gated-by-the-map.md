# 0029. The website's CI jobs are gated by the CI map

Status: accepted. Supersedes [0021](0021-website-ci-job-always-runs.md).

## Context

[0021](0021-website-ci-job-always-runs.md) made the site's job always run and skip its own steps, so that it could be a
required check. Since then the CI rework made the Merge gate the one required check, and a job skipped with `if:`
passes it. The site job no longer needs to start to count.

## Decision

The site's jobs are gated by the CI area map: a job-level `if:` reads the `site` decision in
[`tools/ci/map.ts`](../../tools/ci/map.ts). The Merge gate stays the required check. [What CI runs, and
why](../development/ci.md) describes the mechanism.

## Consequences

- A pull request that leaves the site alone does not start its jobs, so it spends no runner time.
- The site's inputs are rules in the map, not a `git diff` list inside the job.
