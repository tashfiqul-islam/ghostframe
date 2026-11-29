# 0030. The status line is prebuilt, and runs on Bun or on Node

Status: accepted. Amends [0010](0010-status-line-on-bun.md): Bun stays the runtime install prefers.

## Context

The installer built the status line with `bun build` on the user's machine, so it needed Bun, and a user without
Bun had no status line. The dist branch ships built files (`hooks/register.js`), so the status line can ship built
too. Measured on CI runners, p50 of one run, cold and warm, in this repo and a 40,000-file one (the pull request
that added this has the table):

- Bun: 19 to 29 ms on Linux and macOS, 38 to 54 ms on Windows.
- Node 22 and 24: 39 to 65 ms on Linux and macOS, 86 to 99 ms on Windows.
- Deno 2.9: 56 to 113 ms, the slowest on every system, and it needs permission flags in the command.

## Decision

The Release workflow bundles `statusline/main.ts` into `statusline/statusline.js`, CommonJS, with its source map and a `package.json` that says so
(`tools/dist/build.ts`), and `/ghostframe-statusline install` copies it. The script uses `node:` modules only. Install
takes `bun` when it is on `PATH`, otherwise `node` 22.3 or newer (the first with `process.getBuiltinModule`), and
says plainly that it found neither otherwise. A run must take under 50 ms on Bun (`statusline`) and under 150 ms on
Node (`statuslineNode`), both held in the benchmarks. Deno is not supported.

## Consequences

- Install builds nothing, and needs Bun or Node; `tools/dist/runtimes.ts` runs the built file on Bun and on each
  Node in CI (22.3.0, the floor, and 24, by setup-node), on all three systems; locally, on the `node` on `PATH` when there is one.
- The git refresh runs the same runtime again with the flags it was started with.
- A source checkout has no prebuilt script: `bun tools/dist/build.ts --statusline` writes one for install to copy.
