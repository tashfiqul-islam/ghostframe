# ghostframe 1.0.0

The cockpit for Claude Code: a turn timeline, a docked pane with the turn's steps, files, sources, to-do and agents, and a two-row status line.

This branch is the released plugin and nothing else: the Release workflow builds it from `main` at the tag
`v1.0.0` and replaces it on every release. Don't open pull requests against it. Install it from a Claude
Code session with `/plugin marketplace add tashfiqul-islam/ghostframe#dist`, then
`/plugin install ghostframe@ghostframe`.

`hooks/register.js` is the hooks module bundled into one file, and `statusline/statusline.js` the status line, which
Bun or Node 22.3 and newer run; each `.map` beside them maps it back to the source on `main`. The source, the tests,
the documentation and the changelog are on `main`: https://github.com/tashfiqul-islam/ghostframe#readme
