# 0031. The website's font subsets regenerate on demand, and Python is not in the toolchain

Status: accepted. Supersedes one consequence of [0017](0017-website-font-subsets.md): where fontTools is pinned.

## Context

[0017](0017-website-font-subsets.md) has the site build its own font subsets, and its consequences say fontTools, a
Python tool, is "pinned in `mise.toml`". That put Python in the repository's one toolchain, installed for every
contributor and every CI job, to serve a script that runs only when the subset changes.

## Decision

The subsets stay as 0017 decided. They are committed generated files, held to recorded hashes: `coverage.json` holds
each woff2's sha256, and `inputs.json` holds the hash of everything the script is built from (the pinned upstream
files, the glyph lists, fontTools's version and the arguments it runs with). The specs check both, so CI fails a font
file or an input that changed without a regeneration, and needs no Python to do it.

The fonts regenerate only on demand, with `mise -C site run fonts`. That task brings its own tools (mise's task-level
`tools`, in [`site/mise.toml`](../../site/mise.toml)): Python, uv and fontTools, each pinned. Python is not part of
the repository's toolchain: the root `mise.toml` pins no Python tool.

This replaces 0017's consequence about where fontTools is pinned. 0017 keeps its decision and its text.

## Consequences

- Contributors and CI jobs that do not regenerate fonts install no Python.
- Regenerating needs the network and the task's tools, which mise installs on the first run.
- A change to the glyph list, a pin or a `pyftsubset` argument fails `build/fonts/fonts.spec.ts` until the task has
  run and its output is committed.
