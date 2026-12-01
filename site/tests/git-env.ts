// Preloaded before every spec (bunfig.toml [test] preload). A git hook (pre-commit, pre-push) exports GIT_DIR,
// GIT_INDEX_FILE and the like; a spec that runs git in a throwaway repository, or code that runs git with the inherited
// environment (site-data's lastChanged), would then act on the developer's own repository: `git init` there writes its
// core.worktree. Clearing them once, before any spec loads, covers every spec, in any order. Windows names are
// case-blind, so `Git_Dir` counts too.
for (const name of Object.keys(process.env)) if (/^GIT_/i.test(name)) delete process.env[name]
