// What CI runs for a change (docs/development/ci.md): the one map from changed files to areas, and from areas to the
// jobs and steps that guard them, each rule with its reason. The change-detection job (.github/actions/changes),
// `mise run ci:plan` and `mise run ci:run` (tools/ci/ci.ts), the pull request's CI comment and the docs all read this
// file; nothing restates it. `bun tools/ci/ci.ts --check` fails when a workflow job is missing here, when this names a
// job or step no workflow has, or when a tracked file matches no rule but the catch-all.

/** What a changed file belongs to. `all` runs everything. The PR labeller labels each (tools/ci/labels.ts). */
export const AREAS = [
  'docs',
  'settings',
  'readme',
  'site',
  'site-input',
  'plugin',
  'statusline',
  'tests',
  'perf',
  'tools',
  'ci-workflow',
  'workflows',
  'nightly',
  'all'
] as const
export type Area = (typeof AREAS)[number]

/** One rule: the paths it claims (Bun.Glob patterns), the areas they touch, and why. The first rule a path matches decides. */
export type Rule = { id: string; paths: readonly string[]; areas: readonly Area[]; why: string }

export const RULES: readonly Rule[] = [
  // Moved out of shared setup: no workflow, action or tool reads these (a grep of .github/workflows, .github/actions,
  // tools/, hooks/, tests/, statusline/, mise.toml and hk.pkl for each name finds no reader). A path something reads
  // stays shared: .github/actionlint.yaml is actionlint's config.
  {
    id: 'labels',
    paths: ['.github/labels.yml'],
    areas: ['settings', 'tools'],
    why: 'the PR labels: a repo setting the label sync applies, and data tools/ci/labels.ts reads and ci.ts --check holds to commitlint and this map'
  },
  {
    id: 'repo-settings',
    paths: ['.github/rulesets/**', '.github/CODEOWNERS', '.github/ISSUE_TEMPLATE/**', '.github/dependabot.yml'],
    areas: ['settings'],
    why: "repo settings GitHub applies (rulesets, code owners, issue forms, Dependabot's schedule): nothing in CI reads them, so only their JSON and YAML validity and format are checked; actionlint lints none of them"
  },
  {
    id: 'pr-template',
    paths: ['.github/pull_request_template.md'],
    areas: ['settings', 'docs'],
    why: 'the pull request template: GitHub shows it and nothing in CI reads it; Markdown, so the docs checks too'
  },
  // A workflow's own file runs that workflow's jobs, to prove it works, and the gate, which lints every workflow;
  // never another workflow's. A file a workflow runs belongs to that workflow's area too (ci.ts --check holds them).
  {
    id: 'ci-workflow',
    paths: ['.github/workflows/ci.yml'],
    areas: ['ci-workflow', 'workflows'],
    why: "CI's own workflow: every CI job runs to prove it, and no benchmark, since nothing it measures changed"
  },
  {
    id: 'perf-workflow',
    paths: ['.github/workflows/performance.yml'],
    areas: ['perf', 'workflows'],
    why: 'the PERF workflow: the benchmark runs to prove it, and the gate lints it; the tests do not, since no source changed'
  },
  {
    id: 'nightly-workflow',
    paths: ['.github/workflows/benchmarks.yml'],
    areas: ['nightly', 'workflows'],
    why: 'the NIGHTLY workflow: its benchmarks run on the push to main that brings it, and the gate lints it'
  },
  {
    id: 'other-workflows',
    paths: ['.github/workflows/**'],
    areas: ['workflows'],
    why: "the other workflows (PR's title check, which runs on every pull request anyway, and COMMENT, RELEASE, CANARY and SCORECARD, which run from main or on a schedule): the gate lints them"
  },
  {
    id: 'shared-setup',
    paths: [
      '.github/actions/**',
      '.github/actionlint.yaml',
      'mise.toml',
      'hk.pkl',
      '**/package.json',
      '**/*.lock',
      '**/*.lockb',
      '**/tsconfig*.json',
      '.oxfmtrc.json',
      '.rumdl.toml',
      '**/oxlint.config.ts',
      '**/bunfig.toml',
      '.editorconfig',
      '.gitattributes',
      '.gitignore'
    ],
    areas: ['all'],
    why: 'shared setup (the composite actions every workflow uses, the config actionlint reads, the toolchain mise.toml pins, dependencies, type-check, lint and format configs, git attributes): every job depends on it'
  },
  {
    id: 'release-config',
    paths: ['release-please-config.json', '.release-please-manifest.json'],
    areas: ['all'],
    why: 'release config: the release workflow reads it on main and the site reads its bootstrap-sha, so a pull request runs everything rather than nothing'
  },
  {
    id: 'manifest',
    paths: ['.claude-plugin/plugin.json'],
    areas: ['plugin', 'perf', 'readme', 'site'],
    why: "the plugin's manifest: what loads (its runtime), the engine range README's badge repeats, and the facts the site reads"
  },
  {
    id: 'readme-imports',
    paths: ['hooks/shared/look/width.ts', 'hooks/shared/range.ts'],
    areas: ['plugin', 'perf', 'readme', 'site'],
    why: "plugin code README's checks import: the cell width its boxes are measured by, and the range parser; the site's privacy fact scans it"
  },
  {
    id: 'runtime',
    paths: ['hooks/**'],
    areas: ['plugin', 'perf', 'site'],
    why: "the plugin runtime: its tests on three systems, the Performance check, which measures it, and the site's privacy fact, which scans it for network calls"
  },
  {
    id: 'plugin-files',
    paths: ['.claude-plugin/**'],
    areas: ['plugin', 'perf'],
    why: "the plugin's other files (the marketplace entry, the icon): what loads with the runtime, so its tests and the Performance check"
  },
  {
    id: 'engine-types',
    paths: ['types/**'],
    areas: ['plugin'],
    why: "the engine's types: the tests and the gate check against them; nothing measures them"
  },
  {
    id: 'statusline',
    paths: ['statusline/**'],
    areas: ['statusline', 'perf', 'site'],
    why: "the status line: its specs (beside it) on three systems, its rows in the benchmark, and the site's facts (the eye thresholds and widths render.ts holds, the privacy scan)"
  },
  {
    id: 'bench-tests',
    paths: ['tests/bench/**'],
    areas: ['tests', 'perf'],
    why: 'the harness benchmark: test files the Performance check runs, so a change to them changes the measure'
  },
  {
    id: 'tests',
    paths: ['tests/**'],
    areas: ['tests'],
    why: 'tests alone: they run on three systems (a test can break on one), and nothing is measured'
  },
  {
    id: 'bench-tools',
    paths: ['tools/bench/**', 'tools/perf/**', 'tools/live/**'],
    areas: ['perf'],
    why: 'the benchmarks, the probe they load, and the live harness the report-only benchmarks drive'
  },
  {
    id: 'readme-checks',
    paths: ['tools/scripts/readme*', 'tools/scripts/engines.ts'],
    areas: ['tools', 'readme'],
    why: "README's checks themselves (readme.ts, readme-art.ts, engines.ts)"
  },
  {
    id: 'ci-map',
    paths: ['tools/ci/**'],
    areas: ['all'],
    why: 'this map and its runner: a change to them changes what every job does'
  },
  {
    id: 'dist-build',
    paths: ['tools/dist/**'],
    areas: ['tools'],
    why: "the dist branch's runtime set and its build: the gate checks the set covers every import and validates the build; the Release workflow pushes it"
  },
  {
    id: 'dev-tools',
    paths: ['tools/**'],
    areas: ['tools'],
    why: 'the other dev tools (scripts, mockgen, commitlint): the gate lints, type-checks and runs them'
  },
  { id: 'site', paths: ['site/**'], areas: ['site'], why: 'the website: its job' },
  {
    id: 'site-changelog',
    paths: ['CHANGELOG.md'],
    areas: ['docs', 'site-input'],
    why: "the release notes: the Markdown checks, and the site's release pages read them (site/build/site-data)"
  },
  {
    id: 'readme',
    paths: ['README.md', 'docs/design/brand/**'],
    areas: ['docs', 'readme', 'site-input'],
    why: "README and the brand art it shows: the docs checks and README's own, and the site reads both (site/build/site-data)"
  },
  {
    id: 'site-guide',
    paths: ['docs/guide/compatibility.md'],
    areas: ['docs', 'site-input'],
    why: "the compatibility guide: the Markdown checks, and the site's compatibility marks read it (site/build/site-data)"
  },
  {
    id: 'readme-assets',
    paths: ['docs/assets/**'],
    areas: ['docs', 'readme'],
    why: "the art README shows: the docs checks and README's own"
  },
  {
    id: 'site-release-docs',
    paths: ['docs/development/releases/**'],
    areas: ['docs', 'site-input'],
    why: "the release docs: the Markdown checks, and the site's release notes read their prose (site/build/site-data)"
  },
  {
    id: 'words',
    paths: ['**/*.md', 'docs/**', 'LICENSE', '.diagram-design', '.diagram-design/**', '**/*.{png,jpg,jpeg,gif,webp,svg,ico}'],
    areas: ['docs'],
    why: 'words and pictures (CONTRIBUTING, SECURITY, docs/, the licence, diagram sources): the Markdown and link checks'
  },
  { id: 'unclassified', paths: ['**'], areas: ['all'], why: 'a file no rule claims: everything runs, and `ci.ts --check` asks for a rule' }
]

/** A yes or no CI computes from the areas; the change-detection job outputs each under its id. */
export const DECISION_IDS = ['gate', 'docs', 'settings', 'tests', 'plugin_tests', 'perf', 'readme', 'site', 'nightly'] as const
export type Decision = (typeof DECISION_IDS)[number]

/** Each decision: the areas that turn it on (`all` turns on every one but `docs`), and what it guards. */
export const DECISIONS: Readonly<Record<Decision, { areas: readonly Area[]; guards: string }>> = {
  gate: {
    areas: ['plugin', 'statusline', 'tests', 'perf', 'tools', 'site', 'ci-workflow', 'workflows', 'nightly'],
    guards: 'lint, type-check and format of the TypeScript (tools/ and tests/ included), workflow lint, module boundaries, the Markdown'
  },
  docs: { areas: ['docs', 'ci-workflow'], guards: 'the Markdown and its links, for a change with no code (the Quality gate checks them otherwise)' },
  settings: {
    areas: ['settings', 'ci-workflow'],
    guards: "the repo settings' JSON and YAML: that they parse and are formatted, for a change with no code (the Quality gate formats them otherwise)"
  },
  tests: { areas: ['plugin', 'statusline', 'tests', 'ci-workflow'], guards: "the plugin's tests and the status line's specs on Ubuntu, Windows and macOS" },
  plugin_tests: { areas: ['plugin', 'tests', 'ci-workflow'], guards: "the plugin's tests (claude plugin test); the status line alone runs its specs alone" },
  perf: { areas: ['perf'], guards: 'the speed of code on a measured path: the plugin runtime, the status line, the benchmarks, the runtime' },
  readme: { areas: ['readme', 'ci-workflow'], guards: "README.md's boxes, badge and art, and the engine range it repeats" },
  site: { areas: ['site', 'site-input', 'ci-workflow'], guards: 'the website' },
  nightly: { areas: ['perf', 'nightly'], guards: 'the report-only benchmarks and the budget drift guard, on a push to main' }
}

/** One step CI runs through `bun tools/ci/ci.ts step <job> <id>`, and `mise run ci:run` runs locally: the same command. */
export type Step = {
  id: string
  /** The step's name in the workflow and in its failure summary: 2 to 5 words, imperative, no version or command. */
  name: string
  run: string
  when?: Decision
  /** The command a failure says to run here, when `run` holds CI-only parts (an annotation format). */
  repro?: string
}

/**
 * A workflow job: when it runs on a pull request (a decision, `always`, or `never` for jobs that run on main or on a
 * schedule only), why, and the steps CI runs through ci.ts. A job that runs always but does nothing outside its
 * decision (Performance) names that decision with `reports: true`: it never leaves a required check unreported.
 */
export type Job = {
  workflow: string
  job: string
  name: string
  /** A matrix job's labels, one check each (`Test suite · Ubuntu`); ci.ts --check holds them to the workflow's matrix. */
  matrix?: readonly string[]
  runs: Decision | 'always' | 'never'
  why: string
  reports?: true
  steps?: readonly Step[]
  /** What `mise run ci:run` runs for a job CI runs without ci.ts steps; none when it runs on GitHub only. */
  local?: string
}

/** README's checks: its boxes and badge, its art, and the engine range it repeats. */
const README_CHECKS = [
  'bun tools/scripts/engines.ts --self-test',
  'bun tools/scripts/engines.ts --check',
  'bun tools/scripts/readme.ts --self-test',
  'bun tools/scripts/readme.ts --check',
  'bun tools/scripts/readme-art.ts --self-test',
  'bun tools/scripts/readme-art.ts --check'
].join(' && ')

const SITE_INSTALL: Step = { id: 'install', name: 'Install site packages', run: 'bun install --cwd site --frozen-lockfile --ignore-scripts' }

const GATE_STEPS: readonly Step[] = [
  { id: 'lint-js', name: 'Forbid tracked JavaScript', run: 'mise run lint-js' },
  {
    id: 'boundaries',
    name: 'Check module boundaries',
    run: 'bun tools/scripts/boundaries.ts --self-test && bun tools/scripts/boundaries.ts && bun tools/scripts/screens.ts --check'
  },
  { id: 'readme', name: 'Check the README', when: 'readme', run: README_CHECKS },
  { id: 'typecheck-tools', name: 'Type-check the dev tools', run: 'bun run --cwd tools typecheck:tools' },
  {
    id: 'mockgen',
    name: 'Check the Cockpit spec',
    run: 'bun tools/mockgen/gen/build.ts "$CI_TMP/cockpit-v7.md" && cmp docs/design/history/cockpit-v7.md "$CI_TMP/cockpit-v7.md"'
  },
  { id: 'validate', name: 'Validate the plugin', run: 'claude plugin validate --strict .' },
  {
    id: 'dist',
    name: 'Check the dist branch',
    run: 'bun tools/dist/build.ts --self-test && bun tools/dist/build.ts --check && bun tools/dist/build.ts --out "$CI_TMP/dist" && claude plugin validate "$CI_TMP/dist"'
  },
  { id: 'git-env', name: "Check the hook's environment", run: 'bun tools/scripts/git-env.ts --self-test' },
  { id: 'rating-rules', name: 'Check the rating rules', run: 'bun tools/bench/compare.ts --self-test' },
  { id: 'drift-guard', name: 'Check the drift guard', run: 'bun tools/bench/drift.ts --self-test' },
  { id: 'properties', name: 'Run the property tests', run: 'bun run --cwd tools test:properties' },
  // The live checks' helpers, tested against screens built from text and one the engine drew, and type-checked; the live run itself needs a signed-in session.
  {
    id: 'live-specs',
    name: 'Run the live check tests',
    run: 'bun install --cwd tools/live --frozen-lockfile --ignore-scripts && bun test --cwd tools/live && tools/node_modules/.bin/tsrs -p tools/live'
  },
  { id: 'ci-map', name: 'Check the CI map', run: 'bun tools/ci/ci.ts --self-test && bun tools/ci/ci.ts --check' },
  { id: 'lint', name: 'Lint TypeScript', run: 'bun run --cwd tools lint:ci' },
  { id: 'format', name: 'Check formatting', run: 'bun run --cwd tools fmt:check' },
  // On GitHub each finding is an annotation on its line (actionlint's template, zizmor's github format); here, plain text.
  {
    id: 'actionlint',
    name: 'Lint workflows',
    repro: 'actionlint',
    run: `if [ -n "\${GITHUB_ACTIONS:-}" ]; then actionlint -format '{{range $err := .}}::error file={{$err.Filepath}},line={{$err.Line}},col={{$err.Column}},title=actionlint {{$err.Kind}}::{{$err.Message}}\n{{end}}'; else actionlint; fi`
  },
  {
    id: 'zizmor',
    name: 'Audit workflows',
    repro: 'zizmor --offline --persona auditor .github',
    run: 'if [ -n "${GITHUB_ACTIONS:-}" ]; then zizmor --offline --persona auditor --format github .github; else zizmor --offline --persona auditor .github; fi'
  },
  {
    id: 'shellcheck',
    name: 'Lint shell scripts',
    run: 'files=$(git ls-files "*.sh"); if [ -n "$files" ]; then shellcheck $files; else echo "No shell scripts."; fi'
  },
  { id: 'docs', name: 'Check Markdown and links', run: 'mise run lint-docs' }
]

export const JOBS: readonly Job[] = [
  {
    workflow: 'ci.yml',
    job: 'changes',
    name: 'Change detection',
    runs: 'always',
    why: "sorts the pull request's files with this map; every other job's yes or no comes from it"
  },
  { workflow: 'ci.yml', job: 'check', name: 'Lint, types and format', runs: 'gate', why: DECISIONS.gate.guards, steps: GATE_STEPS },
  {
    workflow: 'ci.yml',
    job: 'docs',
    name: 'Docs and links',
    runs: 'docs',
    why: DECISIONS.docs.guards,
    steps: [
      { id: 'docs', name: 'Check Markdown and links', run: 'mise run lint-docs' },
      { id: 'readme', name: 'Check the README', when: 'readme', run: README_CHECKS }
    ]
  },
  {
    workflow: 'ci.yml',
    job: 'tests',
    name: 'Test suite',
    matrix: ['Ubuntu', 'Windows', 'macOS'],
    runs: 'tests',
    why: DECISIONS.tests.guards,
    steps: [
      { id: 'plugin', name: 'Run the plugin tests', when: 'plugin_tests', run: 'bun tools/dist/build.ts --test' },
      { id: 'statusline', name: 'Run the status line specs', run: 'bun test ./statusline' },
      { id: 'runtimes', name: 'Test the Node status line', run: 'bun tools/dist/runtimes.ts --self-test && bun tools/dist/runtimes.ts' }
    ]
  },
  // The site's own gate, `mise -C site run check` (site/mise.toml), split over three jobs so each fits its budget: its
  // tasks, called as a person at the repo root calls them. site/build/checks/tasks.spec.ts holds the two together.
  {
    workflow: 'ci.yml',
    job: 'site',
    name: 'Website build',
    runs: 'site',
    why: `${DECISIONS.site.guards}: its code checks, one build, and the built site's checks`,
    steps: [
      SITE_INSTALL,
      { id: 'code', name: 'Check the site code', run: 'mise -C site run typecheck ::: lint ::: fmt-check ::: test' },
      { id: 'build', name: 'Build the site', run: 'mise -C site run build' },
      { id: 'built', name: 'Check the built site', run: 'mise -C site run checks ::: links ::: e2e-projects' },
      // wrangler's dry run uploads nothing and needs no Cloudflare credentials, so every pull request runs it.
      { id: 'deploy-check', name: 'Dry-run the deploy', run: 'mise -C site run deploy-check' }
    ]
  },
  // One job ran every browser test in about 5 minutes, and 7.7 on a slow runner, past its 8-minute limit (#182). Each
  // job here runs a third of the desktop project with the same two workers, so a test meets the same contention as before.
  {
    workflow: 'ci.yml',
    job: 'site-e2e',
    name: 'Website browser tests',
    matrix: ['1 of 3', '2 of 3', '3 of 3'],
    runs: 'site',
    why: `${DECISIONS.site.guards}: the browser tests on the build job's site, a third of them per job, the timing tests after the last third`,
    // CI runs the step of its matrix shard, and the timing tests in the third; here, all of them.
    steps: [
      SITE_INSTALL,
      { id: 'shard-1', name: 'Run the first third', run: 'mise -C site run e2e-desktop --shard=1/3' },
      { id: 'shard-2', name: 'Run the second third', run: 'mise -C site run e2e-desktop --shard=2/3' },
      { id: 'shard-3', name: 'Run the last third', run: 'mise -C site run e2e-desktop --shard=3/3' },
      { id: 'timing', name: 'Run the timing tests', run: 'mise -C site run e2e-timing' }
    ]
  },
  {
    workflow: 'ci.yml',
    job: 'site-lighthouse',
    name: 'Website Lighthouse',
    matrix: ['Mobile', 'Desktop'],
    runs: 'site',
    why: `${DECISIONS.site.guards}: the Lighthouse budgets on the build job's site, one preset per job`,
    // CI runs the step of its matrix preset; here, both.
    steps: [
      SITE_INSTALL,
      { id: 'mobile', name: 'Run Lighthouse on mobile', run: 'mise -C site run lighthouse-mobile' },
      { id: 'desktop', name: 'Run Lighthouse on desktop', run: 'mise -C site run lighthouse-desktop' }
    ]
  },
  // ADR 0035: the rebuild deploys only when it equals the build the gates tested (site-dist, downloaded to
  // site/dist-tested/). `mise run ci:run` never runs it: the deploy needs the owner's Cloudflare token.
  {
    workflow: 'ci.yml',
    job: 'site-deploy',
    name: 'Website deploy',
    runs: 'never',
    why: 'pushes to main once the site gates pass, when the owner has turned it on',
    steps: [
      SITE_INSTALL,
      { id: 'build', name: 'Build the site', run: 'mise -C site run build' },
      { id: 'compare', name: 'Compare with the tested build', run: 'diff -rq site/dist site/dist-tested' },
      // A rerun of an older main run would deploy an older site over a newer one: only main's head deploys.
      {
        id: 'head',
        name: 'Check main has not moved',
        run: 'git fetch --no-tags --quiet origin main && head=$(git rev-parse FETCH_HEAD) && if [ "$head" != "$GITHUB_SHA" ]; then echo "error: this run deploys $GITHUB_SHA, but main is now at $head: rerun only the latest main run" >&2; exit 1; fi'
      },
      { id: 'deploy', name: 'Deploy the site', run: 'mise -C site run deploy' },
      { id: 'deployed', name: 'Check the deployed site', run: 'mise -C site run deployed' }
    ]
  },
  {
    workflow: 'ci.yml',
    job: 'settings',
    name: 'Repo settings',
    runs: 'settings',
    why: DECISIONS.settings.guards,
    steps: [{ id: 'settings', name: 'Check repo settings', run: 'bun tools/ci/ci.ts settings' }]
  },
  {
    workflow: 'ci.yml',
    job: 'dependencies',
    name: 'Dependency review',
    runs: 'always',
    why: "a new dependency's known vulnerabilities, on every pull request"
  },
  { workflow: 'ci.yml', job: 'ci', name: 'Merge gate', runs: 'always', why: 'the required check: passes only when every job above passed or skipped' },
  {
    workflow: 'pr.yml',
    job: 'title',
    name: 'Title format',
    runs: 'always',
    why: 'the squash commit takes the title, so it must pass commitlint; it runs on every event and never skips'
  },
  {
    workflow: 'performance.yml',
    job: 'performance',
    name: 'Benchmark budgets',
    runs: 'perf',
    reports: true,
    why: `${DECISIONS.perf.guards}; it reports on every pull request and passes at once when nothing measured changed`,
    // Main's plugin and this checkout's, as the check compares them: main in a scratch worktree, removed after.
    local:
      'm="$CI_TMP/gf-perf-main"; git worktree add --detach "$m" origin/main && { bun tools/bench/check.ts --main "$m" --runs 3; s=$?; git worktree remove --force "$m"; exit $s; }'
  },
  {
    workflow: 'performance-comment.yml',
    job: 'comment',
    name: 'PR comment',
    runs: 'never',
    why: 'runs after CI or Performance finishes, from main'
  },
  { workflow: 'benchmarks.yml', job: 'changes', name: 'Change detection', runs: 'never', why: "main's pushes and the nightly run: sorts a push's files" },
  { workflow: 'benchmarks.yml', job: 'bench', name: 'Live benchmarks', runs: 'never', why: "main's pushes on a measured path, and nightly" },
  { workflow: 'benchmarks.yml', job: 'drift', name: 'Budget drift', runs: 'never', why: 'main held to the budgets, on pushes on a measured path and nightly' },
  {
    workflow: 'canary.yml',
    job: 'canary',
    name: 'Engine canary',
    matrix: ['Ubuntu', 'Windows', 'macOS'],
    runs: 'never',
    why: 'weekly, against the latest engine'
  },
  { workflow: 'release.yml', job: 'release-please', name: 'Release', runs: 'never', why: 'pushes to main' },
  { workflow: 'release.yml', job: 'dist', name: 'Dist', runs: 'never', why: 'after a release, or a dry run dispatched from main' },
  { workflow: 'scorecard.yml', job: 'analysis', name: 'Scorecard analysis', runs: 'never', why: 'weekly and on pushes to main' },
  { workflow: 'labels.yml', job: 'label', name: 'PR labels', runs: 'never', why: "on each pull request event, from main's tools: never a merge gate" },
  { workflow: 'labels.yml', job: 'sync', name: 'Label sync', runs: 'never', why: 'on pushes to main that change the label set' }
]

/**
 * The decisions that prove each workflow a change can run before it merges: a file it runs must turn one of them on
 * (ci.ts --check), so a change to the file runs the workflow. The others run from main or on a schedule.
 */
export const WORKFLOW_DECISIONS: Readonly<Record<string, readonly Decision[]>> = {
  'ci.yml': ['gate', 'tests'],
  'performance.yml': ['perf'],
  'benchmarks.yml': ['nightly']
}

/** Each workflow's tag: its `name:`, short and uppercase, so a check reads `CI / Merge gate`. */
export const WORKFLOW_TAGS: Readonly<Record<string, string>> = {
  'ci.yml': 'CI',
  'pr.yml': 'PR',
  'performance.yml': 'PERF',
  'performance-comment.yml': 'COMMENT',
  'benchmarks.yml': 'NIGHTLY',
  'canary.yml': 'CANARY',
  'release.yml': 'RELEASE',
  'scorecard.yml': 'SCORECARD',
  'labels.yml': 'LABELS'
}

const GLOBS = RULES.map(r => ({ rule: r, globs: r.paths.map(p => new Bun.Glob(p)) }))

/**
 * The rule a path falls under: the first that claims it.
 * @param path a repo-relative path, with forward slashes
 * @returns the rule (the catch-all when no other claims it)
 */
export function ruleOf(path: string): Rule {
  const hit = GLOBS.find(g => g.globs.some(glob => glob.match(path)))

  if (hit === undefined) throw new Error(`no rule, not even the catch-all, claims ${path}`)

  return hit.rule
}

/** What a change needs: each file's rule, the areas touched, and every decision. */
export type Plan = { files: { path: string; rule: string }[]; areas: Area[]; decisions: Record<Decision, boolean>; why: string }

/**
 * The plan for a set of changed files, or for everything (a push, a scheduled run, the release pull request).
 * @param files the changed files, repo-relative
 * @param everything why everything runs regardless of the files, when it does
 * @returns the plan
 */
export function planOf(files: readonly string[], everything?: string): Plan {
  const matched = files.filter(f => f.length > 0).map(path => ({ path, rule: ruleOf(path).id }))
  const touched = new Set<Area>(everything === undefined ? matched.flatMap(f => RULES.find(r => r.id === f.rule)?.areas ?? []) : ['all'])
  const all = touched.has('all')
  const on = (d: Decision): boolean => all || DECISIONS[d].areas.some(a => touched.has(a))
  const gate = on('gate')
  // Docs runs only where the gate does not, which checks the Markdown too.
  const decisions: Record<Decision, boolean> = {
    gate,
    // Docs and Repo settings stand in for the gate on a change with no code; a change to ci.yml runs them to prove them.
    docs: (!gate && touched.has('docs')) || touched.has('ci-workflow'),
    settings: (!gate && touched.has('settings')) || touched.has('ci-workflow'),
    tests: on('tests'),
    plugin_tests: on('plugin_tests'),
    perf: on('perf'),
    readme: on('readme'),
    site: on('site'),
    nightly: on('nightly')
  }

  return { files: matched, areas: [...touched].toSorted(), decisions, why: everything ?? (all ? 'a file in a rule that runs everything' : 'the files changed') }
}

/**
 * Whether a job runs on a pull request with this plan.
 * @param job the job
 * @param plan the plan
 * @returns whether it does its work
 */
export const runsIn = (job: Job, plan: Plan): boolean => (job.runs === 'always' ? true : job.runs === 'never' ? false : plan.decisions[job.runs])
