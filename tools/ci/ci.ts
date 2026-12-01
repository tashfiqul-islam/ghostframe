// CI's runner over tools/ci/map.ts (docs/development/ci.md): one module for what CI runs, locally and on GitHub.
//
//   bun tools/ci/ci.ts plan [--base <ref>]   what CI will run for this branch against main (mise run ci:plan)
//   bun tools/ci/ci.ts run [job…]            run that set here, or the jobs named (mise run ci:run [-- job…])
//   bun tools/ci/ci.ts step <job> <id>       one step, as CI runs it; a failure ends with a short summary
//   bun tools/ci/ci.ts settings              the repo settings' JSON and YAML parse and are formatted
//   bun tools/ci/ci.ts github                the change-detection job: decisions to GITHUB_OUTPUT, the plan to the summary
//   bun tools/ci/ci.ts report                the CI job: every job's result, the summary and the pull request comment
//   bun tools/ci/ci.ts comment --kind <ci|performance> --data <file> --repo-url <url> [--report-url <url>] [--old <file>]
//                                            the pull request's one comment with this run's report in it, to stdout
//   bun tools/ci/ci.ts --check               the map against the workflows and the tracked files
//   bun tools/ci/ci.ts --self-test
import { spawnSync } from 'node:child_process'
import { appendFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, posix, resolve } from 'node:path'

import { leakMessage, privateTemp } from './leaks'
import { MARKER, OLD_MARKERS, ciDataOf, perfDataOf, render, selfTest as commentSelfTest, stateOf, type CiData, type State } from './comment'
import { labelChange, labelConfigOf, labelProblems, labelSync, labelsFor, selfTest as labelsSelfTest, titleOf } from './labels'
import {
  DECISION_IDS,
  DECISIONS,
  JOBS,
  RULES,
  WORKFLOW_DECISIONS,
  WORKFLOW_TAGS,
  planOf,
  ruleOf,
  runsIn,
  type Decision,
  type Job,
  type Plan,
  type Step
} from './map'

const ROOT = resolve(import.meta.dirname, '..', '..')
const WORKFLOWS = join(ROOT, '.github', 'workflows')
const args = process.argv.slice(2)
const argOf = (name: string): string | undefined => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined)

/** Parsed YAML and JSON, read without trusting their shape. */
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const field = (v: unknown, key: string): unknown => (isRecord(v) ? v[key] : undefined)
const text = (v: unknown): string => (typeof v === 'string' ? v : '')
const entries = (v: unknown): [string, unknown][] => (isRecord(v) ? Object.entries(v) : [])

/**
 * A `gh` command, which reads its token from GH_TOKEN: its output, or a throw naming the command and what it said.
 * @param a the command's arguments
 * @param input what it reads on stdin (a request body for `--input -`)
 * @returns what it printed
 */
const gh = (a: readonly string[], input?: string): string => runProgram('gh', a, input)

/**
 * A program's output, or a throw naming the command and what went wrong: its spawn error (ENOENT, ENOBUFS) or what it
 * said, so a failure is never blank.
 * @param program the program
 * @param a its arguments
 * @param input what it reads on stdin
 * @returns what it printed
 */
export function runProgram(program: string, a: readonly string[], input?: string): string {
  // A pull request's files with their patches pass Node's default 1 MiB (#137's were 1.4 MB): read up to 256 MiB.
  const r = spawnSync(program, a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, ...(input === undefined ? {} : { input }) })

  if (r.error !== undefined || r.status !== 0) {
    // A spawn error's partial output (ENOBUFS: the first 256 MiB) is no message: only its stderr is.
    const spawned = r.error === undefined ? undefined : `${'code' in r.error ? String(r.error.code) : 'spawn error'} (${r.error.message})`

    throw new Error(
      `${program} ${a.slice(0, 4).join(' ')}: ${[spawned, (r.stderr || (spawned === undefined ? r.stdout : '') || '').trim()].filter(Boolean).join(': ')}`
    )
  }

  return r.stdout
}

/** A `gh api` call's JSON. */
const ghJson = (a: readonly string[]): unknown => JSON.parse(gh(a)) as unknown
const list = (v: unknown): unknown[] => (Array.isArray(v) ? (v as unknown[]) : [])

const git = (...a: string[]): string => {
  const r = spawnSync('git', a, { cwd: ROOT, encoding: 'utf8' })

  if (r.status !== 0) throw new Error(`git ${a.join(' ')}: ${r.stderr}`)

  return r.stdout
}
const lines = (s: string): string[] =>
  s
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean)

/** The jobs a pull request shows, in the order the plan lists them. */
const PR_JOBS = JOBS.filter(j => j.runs !== 'never')
const jobOf = (id: string): Job => {
  const job = PR_JOBS.find(j => j.job === id)

  if (job === undefined) throw new Error(`no pull request job ${id}: one of ${PR_JOBS.map(j => j.job).join(', ')}`)

  return job
}
const decisionOf = (job: Job): Decision | undefined => (job.runs === 'always' || job.runs === 'never' ? undefined : job.runs)
const stepRuns = (s: Step, plan: Plan): boolean => s.when === undefined || plan.decisions[s.when]

/**
 * Why a job runs or skips under a plan, in a few words, from the map.
 * @param job the job
 * @param plan the plan
 * @returns the reason
 */
export function reasonOf(job: Job, plan: Plan): string {
  const d = decisionOf(job)

  if (d === undefined) return job.why
  if (plan.decisions[d]) return `${DECISIONS[d].guards}; touched: ${plan.areas.filter(a => a === 'all' || DECISIONS[d].areas.includes(a)).join(', ')}`

  // Docs and Repo settings stand in for the Quality gate on a change with no code; where it runs, it does their work.
  if (d === 'docs' && plan.decisions.gate) return 'the Quality gate checks the Markdown here'
  if (d === 'settings' && plan.decisions.gate) return 'the Quality gate formats the repo settings here'

  return `guards ${DECISIONS[d].guards}; this change touches none of ${DECISIONS[d].areas.join(', ')}`
}

/** The command that runs a job here: its steps under the plan, or its local command; none for GitHub-only jobs. */
const localOf = (job: Job, plan: Plan): string | undefined =>
  (job.steps === undefined ? job.local !== undefined : job.steps.some(s => stepRuns(s, plan))) ? `mise run ci:run -- ${job.job}` : undefined

/**
 * The plan as Markdown: which areas were touched and by which files (each rule's reason), and every job's yes or no.
 * @param plan the plan
 * @returns the Markdown
 */
export function planText(plan: Plan): string {
  const byRule = new Map<string, string[]>()

  for (const f of plan.files) byRule.set(f.rule, [...(byRule.get(f.rule) ?? []), f.path])

  return [
    `**Areas:** ${plan.areas.join(', ') || 'none'} (${plan.why})`,
    '',
    ...[...byRule].map(([id, paths]) => {
      const rule = RULES.find(r => r.id === id)
      const shown = paths
        .slice(0, 8)
        .map(p => `\`${p}\``)
        .join(', ')

      return `- **${id}** (${rule?.why}): ${shown}${paths.length > 8 ? ` and ${paths.length - 8} more` : ''}`
    }),
    ...(byRule.size > 0 ? [''] : []),
    '| Job | Runs | Why | Locally |',
    '| --- | --- | --- | --- |',
    ...PR_JOBS.flatMap(j => {
      const runs = runsIn(j, plan)
      const local = runs ? localOf(j, plan) : undefined
      const row = (name: string): string => `| ${name} | ${runs ? 'yes' : 'skipped'} | ${reasonOf(j, plan)} | ${local === undefined ? '' : `\`${local}\``} |`

      return j.matrix === undefined ? [row(j.name)] : j.matrix.map(label => row(`${j.name} · ${label}`))
    })
  ].join('\n')
}

/**
 * The CI job's summary: the result, each job's result and why, and for a failure the command that reproduces it here
 * and where its first errors are.
 * @param plan the plan the change-detection job made (undefined when it failed)
 * @param results each ci.yml job's result (success, failure, cancelled, skipped)
 * @param runUrl this run
 * @returns the summary
 */
export function reportOf(plan: Plan | undefined, results: Readonly<Record<string, string>>, runUrl: string): string {
  const failed = Object.entries(results).filter(([, r]) => r !== 'success' && r !== 'skipped')
  const head = failed.length === 0 ? '**CI passed.**' : `**CI failed:** ${failed.map(([j]) => PR_JOBS.find(x => x.job === j)?.name ?? j).join(', ')}.`
  const rows = PR_JOBS.filter(j => j.workflow === 'ci.yml' && j.job !== 'ci').map(j => {
    const result = results[j.job] ?? 'not run'
    const why = plan === undefined ? '' : reasonOf(j, plan)

    return `| ${j.name} | ${result === 'success' ? 'passed' : result} | ${why} |`
  })
  const fixes = failed.flatMap(([id]) => {
    const job = PR_JOBS.find(j => j.job === id)
    const local = job === undefined || plan === undefined ? undefined : localOf(job, plan)

    return [
      `- **${job?.name ?? id}**: ${local === undefined ? 'runs on GitHub only' : `reproduce with \`${local}\``}; its first errors: the job's summary, or \`gh run view ${runUrl.split('/').pop()} --log-failed\`.`
    ]
  })

  return [
    '## CI',
    '',
    head,
    '',
    ...(fixes.length > 0 ? [...fixes, ''] : []),
    '| Job | Result | Why |',
    '| --- | --- | --- |',
    ...rows,
    '',
    ...(plan === undefined
      ? ['The change detection failed, so nothing was planned.']
      : ['<details><summary>What changed, and the plan</summary>', '', planText(plan), '', '</details>']),
    '',
    `[The run](${runUrl}). Before pushing, \`mise run ci:plan\` prints this plan for your branch.`
  ].join('\n')
}

/**
 * What the CI job reports for the pull request comment (tools/ci/comment.ts): the result, each failed job and its
 * local command, the areas, and which jobs ran and skipped.
 * @param plan the plan the change-detection job made (undefined when it failed)
 * @param results each ci.yml job's result (success, failure, cancelled, skipped)
 * @returns the data
 */
export function ciDataFor(plan: Plan | undefined, results: Readonly<Record<string, string>>): CiData {
  const failed = Object.entries(results)
    .filter(([, r]) => r !== 'success' && r !== 'skipped')
    .map(([id]) => {
      const job = PR_JOBS.find(j => j.job === id)
      const local = job === undefined || plan === undefined ? undefined : localOf(job, plan)

      return { name: job?.name ?? id, ...(local === undefined ? {} : { local }) }
    })
  // The jobs that do work, not the two that only plan and gather.
  const shown = PR_JOBS.filter(j => j.job !== 'changes' && j.job !== 'ci')

  return {
    passed: failed.length === 0,
    failed,
    areas: plan?.areas ?? [],
    ran: plan === undefined ? [] : shown.filter(j => runsIn(j, plan)).map(j => j.name),
    skipped: plan === undefined ? [] : shown.filter(j => !runsIn(j, plan)).map(j => j.name),
    // The files that made everything run: each in a rule whose areas are all of them.
    shared: plan === undefined ? [] : plan.files.filter(f => RULES.find(r => r.id === f.rule)?.areas.includes('all') === true).map(f => f.path)
  }
}

/**
 * A failed step's summary: the command, the first lines that look like errors (else the last lines), and how to
 * reproduce it.
 * @param job the job's id
 * @param step the step
 * @param output everything it printed
 * @param code its exit code
 * @returns the Markdown
 */
export function failureOf(job: string, step: Step, output: string, code: number): string {
  const all = output.split('\n').map(l => l.trimEnd())
  const errors = all.filter(l => /\berror\b|\bfail(ed|ure)?\b|✗|✖|panic|expected|AssertionError|::error/i.test(l) && !/\b0 fail/.test(l))
  const shown = (errors.length > 0 ? errors : all.filter(Boolean)).slice(errors.length > 0 ? 0 : -20).slice(0, 20)

  return [
    `### ❌ ${step.name} (${job}, exit ${code})`,
    '',
    '```text',
    `$ ${step.run}`,
    ...shown,
    '```',
    '',
    `Reproduce: \`${step.repro ?? step.run}\`, or the whole job: \`mise run ci:run -- ${job}\`.`
  ].join('\n')
}

/**
 * Runs one step through bash, its output streamed and kept; on a failure, its summary goes to the end of the log and
 * to the job summary. The step gets a temp folder of its own (`CI_TMP`, and every `tmpdir()` in it), and a step that
 * leaves a `gf-*` or `ghostframe-bench-*` folder in it fails, naming the folder (#139).
 * @param job the job's id
 * @param step the step
 * @returns its exit code
 */
async function runStep(job: string, step: Step): Promise<number> {
  const env = { ...process.env }
  const scratch = privateTemp(env)

  env['CI_TMP'] = scratch.root
  console.log(`$ ${step.run}`)
  const p = Bun.spawn(['bash', '-c', step.run], { cwd: ROOT, env, stdout: 'pipe', stderr: 'pipe' })
  let output = ''
  const pump = async (s: ReadableStream<Uint8Array>, to: NodeJS.WriteStream): Promise<void> => {
    for await (const chunk of s) {
      const piece = Buffer.from(chunk).toString('utf8')

      output += piece
      to.write(piece)
    }
  }

  await Promise.all([pump(p.stdout, process.stdout), pump(p.stderr, process.stderr)])
  const exit = await p.exited
  const left = scratch.finish()
  const leak = left.length === 0 ? '' : `error: ${leakMessage(left)}`
  const code = exit === 0 && leak !== '' ? 1 : exit

  if (leak !== '') console.error(leak)
  if (code !== 0) {
    const summary = failureOf(job, step, `${output}\n${leak}`, code)

    console.log(`\n${summary}`)
    const file = process.env['GITHUB_STEP_SUMMARY']

    if (file !== undefined) appendFileSync(file, `${summary}\n\n`)
  }

  return code
}

/**
 * One step of any job map.ts gives steps, as CI runs it: the main-only ones too (the deploy), unlike `ci:run`, which
 * runs pull request jobs only.
 * @param jobId the job's id
 * @param stepId the step's id
 * @returns the step
 */
export function stepOf(jobId: string, stepId: string): Step {
  const step = JOBS.find(j => j.job === jobId && j.steps !== undefined)?.steps?.find(s => s.id === stepId)

  if (step === undefined) throw new Error(`no step ${stepId} in job ${jobId}`)

  return step
}

/** This branch's changed files against main: committed, staged, unstaged and untracked. */
function localFiles(base: string): string[] {
  const from = lines(git('merge-base', base, 'HEAD'))[0] ?? base

  return [...new Set([...lines(git('diff', '--name-only', '--no-renames', from)), ...lines(git('ls-files', '--others', '--exclude-standard'))])]
}

/** The plan for this run on GitHub: a pull request's own files, else everything. */
function githubPlan(): Plan {
  const event = process.env['GITHUB_EVENT_NAME'] ?? ''
  const head = process.env['GITHUB_HEAD_REF'] ?? ''

  if (head.startsWith('release-please--')) return planOf([], 'the release pull request')
  if (event === 'pull_request' || (event === 'push' && process.env['DIFF_PUSHES'] === 'true')) {
    return planOf(lines(git('diff', '--name-only', '--no-renames', 'HEAD^1', 'HEAD')))
  }

  return planOf([], `a ${event} run`)
}

/**
 * The repo settings' own check: each JSON or YAML file under the repo-settings rules parses, and oxfmt finds it
 * formatted. Nothing else in CI reads these files, so this is all a change to them needs.
 * @returns the problems, none when every file passes
 */
function settingsProblems(): string[] {
  const claimed = new Set(['repo-settings', 'pr-template'])
  const data = lines(git('ls-files')).filter(f => claimed.has(ruleOf(f).id) && /\.(json|ya?ml)$/.test(f))
  const problems: string[] = []

  for (const f of data) {
    const source = readFileSync(join(ROOT, f), 'utf8')

    try {
      if (f.endsWith('.json')) JSON.parse(source)
      else Bun.YAML.parse(source)
    } catch (e) {
      problems.push(`${f} does not parse: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  const fmt = spawnSync('bash', ['-c', 'tools/node_modules/.bin/oxfmt --check "$@"', 'oxfmt', ...data], { cwd: ROOT, encoding: 'utf8' })

  if (fmt.status !== 0) problems.push(`oxfmt --check: ${fmt.stdout}${fmt.stderr}`.trim())
  console.log(`${data.length} repo settings files: ${data.join(', ')}`)

  return problems
}

/**
 * The repo files a module needs to run: it and its relative imports, followed.
 * @param entry the module, repo-relative
 * @returns every file, repo-relative
 */
export function importsOf(entry: string): string[] {
  const seen = new Set<string>()
  const todo = [entry]

  for (let f = todo.pop(); f !== undefined; f = todo.pop()) {
    if (seen.has(f)) continue
    seen.add(f)
    for (const m of readFileSync(join(ROOT, f), 'utf8').matchAll(/from '(\.{1,2}\/[^']+)'/g)) {
      const target = posix.join(posix.dirname(f), m[1] ?? '')

      todo.push(/\.tsx?$/.test(target) ? target : existsSync(join(ROOT, `${target}.ts`)) ? `${target}.ts` : `${target}.tsx`)
    }
  }

  return [...seen].toSorted()
}

/**
 * Whether a sparse checkout holds a file: one of its patterns (`/tools/ci/`, `/mise.toml`) is the file or a folder
 * above it.
 * @param patterns the checkout's sparse-checkout lines
 * @param file a repo-relative path
 * @returns whether the checkout has it
 */
export const sparseHas = (patterns: readonly string[], file: string): boolean =>
  patterns.some(p => {
    const path = p.replace(/^\//, '')

    return path.endsWith('/') ? file.startsWith(path) : file === path
  })

/**
 * Every job that runs tools/ci/ci.ts from a sparse checkout must check out all it imports: else it fails on GitHub
 * with "Cannot find module", where a full local checkout passes.
 * @returns the problems
 */
function sparseProblems(): string[] {
  const needed = importsOf('tools/ci/ci.ts')
  const problems: string[] = []

  for (const file of readdirSync(WORKFLOWS).filter(f => f.endsWith('.yml'))) {
    for (const [id, job] of entries(field(Bun.YAML.parse(readFileSync(join(WORKFLOWS, file), 'utf8')), 'jobs'))) {
      const steps = list(field(job, 'steps'))

      if (!steps.some(s => text(field(s, 'run')).includes('tools/ci/ci.ts'))) continue
      for (const s of steps) {
        const sparse = text(field(field(s, 'with'), 'sparse-checkout'))

        if (sparse === '') continue
        const patterns = lines(sparse)

        for (const f of needed.filter(n => !sparseHas(patterns, n)))
          problems.push(`${file}: job ${id} runs tools/ci/ci.ts, but its sparse checkout leaves out ${f}`)
      }
    }
  }

  return problems
}

/**
 * Why a step's name breaks the naming rules (docs/development/ci.md, "Names"), or undefined when it keeps them: an
 * imperative phrase of 2 to 5 words in sentence case, with no version, SHA, URL, `@` or expression in it.
 * @param name the step's name, undefined when it has none
 * @returns the reason, or undefined
 */
export function stepNameProblem(name: string | undefined): string | undefined {
  if (name === undefined || name.trim() === '') return 'has no name'
  const words = name.trim().split(/\s+/).length

  if (words < 2 || words > 5) return `"${name}" has ${words} words, not 2 to 5`
  if (!/^[A-Z]/.test(name)) return `"${name}" does not start with a capital`
  if (/@|:\/\/|\$\{\{|\bv?\d+\.\d+|\b[0-9a-f]{7,40}\b|[`()]/.test(name)) return `"${name}" holds a version, SHA, URL, @, expression, backtick or parenthesis`

  return undefined
}

/**
 * The names: each workflow's tag and each job's name are the map's (a matrix job's name may add ` · ${{ matrix.label }}`),
 * every step in every workflow and composite action keeps the naming rules, and a step run through ci.ts has the name
 * the map gives it.
 * @returns the problems
 */
function nameProblems(): string[] {
  const problems: string[] = []
  const stepsIn = (where: string, steps: unknown[]): void => {
    for (const [i, st] of steps.entries()) {
      const problem = stepNameProblem(text(field(st, 'name')) || undefined)

      if (problem !== undefined) problems.push(`${where}: step ${i + 1} ${problem}`)
      const m = /tools\/ci\/ci\.ts step (\S+) (\S+)/.exec(text(field(st, 'run')))
      const mapped = m === null ? undefined : JOBS.find(j => j.job === m[1] && j.workflow.length > 0)?.steps?.find(x => x.id === m[2])

      if (mapped !== undefined && text(field(st, 'name')) !== mapped.name)
        problems.push(`${where}: step ${m?.[1]} ${m?.[2]} is named "${text(field(st, 'name'))}", not the map's "${mapped.name}"`)
    }
  }

  for (const file of readdirSync(WORKFLOWS).filter(f => f.endsWith('.yml'))) {
    const wf = Bun.YAML.parse(readFileSync(join(WORKFLOWS, file), 'utf8'))

    if (text(field(wf, 'name')) !== WORKFLOW_TAGS[file])
      problems.push(`${file}: named "${text(field(wf, 'name'))}", not its tag "${WORKFLOW_TAGS[file] ?? '(none in map.ts)'}"`)
    for (const [id, job] of entries(field(wf, 'jobs'))) {
      const mapped = JOBS.find(j => j.workflow === file && j.job === id)
      const name = text(field(job, 'name'))
      // A matrix job's name is the map's plus its label, and its labels are the map's, in order.
      const want = mapped?.matrix === undefined ? mapped?.name : `${mapped.name} · \${{ matrix.label }}`
      const labels = list(field(field(field(job, 'strategy'), 'matrix'), 'include')).map(i => text(field(i, 'label')))

      if (mapped !== undefined && name !== want) problems.push(`${file}: job ${id} is named "${name}", not the map's "${want}"`)
      if (mapped !== undefined && JSON.stringify(labels) !== JSON.stringify(mapped.matrix ?? []))
        problems.push(`${file}: job ${id} has the matrix labels [${labels.join(', ')}], not the map's [${(mapped.matrix ?? []).join(', ')}]`)
      stepsIn(`${file} job ${id}`, list(field(job, 'steps')))
    }
  }
  for (const action of readdirSync(join(ROOT, '.github', 'actions'))) {
    const yml = Bun.YAML.parse(readFileSync(join(ROOT, '.github', 'actions', action, 'action.yml'), 'utf8'))

    if (stepNameProblem(text(field(yml, 'name')) || undefined) !== undefined)
      problems.push(`.github/actions/${action}: its name ${stepNameProblem(text(field(yml, 'name')) || undefined)}`)
    stepsIn(`.github/actions/${action}`, list(field(field(yml, 'runs'), 'steps')))
  }

  return problems
}

/** The repo scripts a command line runs: paths under the code folders, ending in a script's extension. */
export const scriptsIn = (command: string): string[] =>
  [...command.matchAll(/\b(?:tools|tests|statusline|hooks|scripts)\/[\w./-]+\.(?:ts|tsx|sh)\b/g)].map(m => m[0])

/**
 * Every repo script a workflow runs (its run: lines, and for CI the commands map.ts holds for its steps) must turn on
 * one of the decisions that prove that workflow (WORKFLOW_DECISIONS): else a change to the script would not run the
 * workflow that depends on it.
 * @returns the problems
 */
function calledProblems(): string[] {
  const tracked = new Set(lines(git('ls-files')))
  const problems: string[] = []

  for (const [file, decisions] of Object.entries(WORKFLOW_DECISIONS)) {
    const runs = entries(field(Bun.YAML.parse(readFileSync(join(WORKFLOWS, file), 'utf8')), 'jobs')).flatMap(([, job]) =>
      list(field(job, 'steps')).map(s => text(field(s, 'run')))
    )
    const mapped = JOBS.flatMap(j => (j.workflow === file ? [...(j.steps ?? []).map(s => s.run), j.local ?? ''] : []))

    for (const script of new Set([...runs, ...mapped].flatMap(scriptsIn))) {
      if (!tracked.has(script)) continue
      const plan = planOf([script])

      if (!decisions.some(d => plan.decisions[d]))
        problems.push(`${file} runs ${script}, but a change to it turns on none of ${decisions.join(', ')} (rule ${ruleOf(script).id})`)
    }
  }

  return problems
}

/** A parsed TOML table, or a throw naming it. */
const table = (v: unknown, what: string): Record<string, unknown> => {
  if (!isRecord(v)) throw new Error(`${what} is not a table`)

  return v
}

/** A repo TOML file, parsed. */
const toml = (path: string): unknown => Bun.TOML.parse(readFileSync(join(ROOT, path), 'utf8'))

/** mise's tasks, by config: the repo root's (`mise run x`) and the site's (`mise -C site run x`). */
type MiseTasks = Readonly<Record<'root' | 'site', Record<string, unknown>>>

/**
 * The commands a command line runs, with each `mise run` and `mise -C site run` task it names opened up: the task's
 * run lines, the tasks it runs and the tasks it depends on, to the end.
 * @param command a run: line or a map.ts step's command
 * @param tasks the tasks of each mise config
 * @param tools when given, gets each opened task's own pinned tools, as name@version
 * @returns the command and every command its tasks run
 */
export function commandsOf(command: string, tasks: MiseTasks, tools?: Set<string>): string[] {
  const out = [command]
  const open = (config: 'root' | 'site', name: string, seen: Set<string>): void => {
    if (seen.has(`${config}:${name}`)) return
    seen.add(`${config}:${name}`)
    const task = tasks[config][name]

    if (task === undefined) throw new Error(`mise task ${name} is not in ${config === 'root' ? 'mise.toml' : 'site/mise.toml'}`)
    for (const [tool, version] of entries(field(task, 'tools'))) tools?.add(`${tool}@${text(version)}`)
    for (const d of list(field(task, 'depends'))) open(config, text(d), seen)
    const run = field(task, 'run')

    for (const r of Array.isArray(run) ? run : [run]) {
      if (typeof r === 'string') out.push(...commandsOf(r, tasks, tools))
      for (const t of [field(r, 'task'), ...list(field(r, 'tasks'))]) if (typeof t === 'string') open(config, t, seen)
    }
  }

  for (const m of command.matchAll(/\bmise (?:-C (site) )?run ([\w:-]+(?: ::: [\w:-]+)*)/g))
    for (const name of m[2]!.split(' ::: ')) open(m[1] === 'site' ? 'site' : 'root', name, new Set())

  return out
}

/**
 * The pinned tools a job's commands call but its setup does not install. CI never installs a tool after setup
 * (MISE_AUTO_INSTALL=false in .github/actions/setup), so such a step would fail on the missing command.
 * @param listed the tools the job's setup step installs
 * @param commands every command the job runs, tasks opened up
 * @param pinned the tools mise.toml pins
 * @returns the tools missing from `listed`
 */
export const toolsMissing = (listed: readonly string[], commands: readonly string[], pinned: readonly string[]): string[] =>
  pinned.filter(t => !listed.includes(t) && commands.some(c => new RegExp(`(?<![\\w./-])${t}(?![\\w-])`).test(c)))

/**
 * Every job that sets up the toolchain lists in its `tools` input each pinned tool its steps call, through mise
 * tasks too, and each tool a task it runs pins for itself, as name@version: the setup action installs them with the
 * job's token and cache, and nothing installs one later (a task's own tool would silently fall back to the runner's).
 * @returns the problems
 */
function toolProblems(): string[] {
  const root = toml('mise.toml')
  const tasks: MiseTasks = {
    root: table(field(root, 'tasks'), 'mise.toml [tasks]'),
    site: table(field(toml('site/mise.toml'), 'tasks'), 'site/mise.toml [tasks]')
  }
  const pinned = Object.keys(table(field(root, 'tools'), 'mise.toml [tools]'))
  const problems: string[] = []

  for (const file of readdirSync(WORKFLOWS).filter(f => f.endsWith('.yml'))) {
    for (const [id, job] of entries(field(Bun.YAML.parse(readFileSync(join(WORKFLOWS, file), 'utf8')), 'jobs'))) {
      const steps = list(field(job, 'steps'))
      const setup = steps.find(s => text(field(s, 'uses')).endsWith('.github/actions/setup'))

      if (setup === undefined) continue
      const listed = (text(field(field(setup, 'with'), 'tools')) || 'bun').split(/\s+/)
      const mapped = JOBS.find(j => j.workflow === file && j.job === id)?.steps ?? []
      const taskTools = new Set<string>()
      const commands = [...steps.map(s => text(field(s, 'run'))), ...mapped.map(s => s.run)].flatMap(c => commandsOf(c, tasks, taskTools))

      for (const t of toolsMissing(listed, commands, pinned)) problems.push(`${file}: job ${id} calls ${t}, but its setup step's tools do not list it`)
      for (const t of taskTools)
        if (!listed.includes(t)) problems.push(`${file}: job ${id} runs a mise task that pins ${t}, but its setup step's tools do not list it`)
    }
  }

  return problems
}

/**
 * Every website job (ci.yml's site*) reads the site's origin from the owner's repository variable, so the build, the
 * browser tests, Lighthouse and the deploy's rebuild agree (ADR 0035).
 * @param jobs ci.yml's jobs, by id
 * @returns the problems
 */
export function siteOriginProblems(jobs: readonly (readonly [string, unknown])[]): string[] {
  const want = '${{ vars.SITE_ORIGIN }}'
  return jobs.flatMap(([id, job]) => {
    if (!id.startsWith('site')) return []
    const got = text(field(field(job, 'env'), 'SITE_ORIGIN'))
    return got === want ? [] : [`ci.yml: job ${id} sets SITE_ORIGIN to ${got || '(unset)'}, not ${want}`]
  })
}

/** The checks: every workflow job is in the map and every job and step the map names exists, and every tracked file has a rule. */
function check(): string[] {
  const problems: string[] = []
  const files = readdirSync(WORKFLOWS).filter(f => f.endsWith('.yml'))
  const jobsOf = (file: string): [string, unknown][] => entries(field(Bun.YAML.parse(readFileSync(join(WORKFLOWS, file), 'utf8')), 'jobs'))

  for (const file of files) {
    for (const [id, job] of jobsOf(file)) {
      const mapped = JOBS.find(j => j.workflow === file && j.job === id)

      if (mapped === undefined) {
        problems.push(`${file}: job ${id} is not in tools/ci/map.ts JOBS`)
        continue
      }
      const ran = list(field(job, 'steps')).flatMap(s => {
        const m = /tools\/ci\/ci\.ts step (\S+) (\S+)/.exec(text(field(s, 'run')))

        return m === null ? [] : [{ job: m[1], id: m[2], if: text(field(s, 'if')) }]
      })

      for (const r of ran) {
        const step = r.job === id ? mapped.steps?.find(s => s.id === r.id) : undefined

        if (step === undefined) problems.push(`${file}: job ${id} runs step ${r.job} ${r.id}, which map.ts does not have`)
        else if (step.when !== undefined && !r.if.includes(`outputs.${step.when}`))
          problems.push(`${file}: step ${id} ${r.id} runs when ${step.when}, but its if: does not say so`)
      }
      for (const s of mapped.steps ?? []) if (!ran.some(r => r.id === s.id)) problems.push(`${file}: job ${id} never runs map.ts step ${s.id}`)
      if (file === 'ci.yml' && id === 'changes') {
        for (const d of DECISION_IDS) if (field(field(job, 'outputs'), d) === undefined) problems.push(`ci.yml: the changes job does not output ${d}`)
      }
    }
  }
  for (const j of JOBS) {
    if (!files.includes(j.workflow)) problems.push(`map.ts names ${j.workflow}, which does not exist`)
    else if (!jobsOf(j.workflow).some(([id]) => id === j.job)) problems.push(`map.ts names ${j.workflow} job ${j.job}, which does not exist`)
  }
  const outputs = field(Bun.YAML.parse(readFileSync(join(ROOT, '.github', 'actions', 'changes', 'action.yml'), 'utf8')), 'outputs')

  for (const d of DECISION_IDS) if (field(outputs, d) === undefined) problems.push(`.github/actions/changes: no output ${d}`)
  problems.push(...sparseProblems(), ...nameProblems(), ...calledProblems(), ...toolProblems(), ...siteOriginProblems(jobsOf('ci.yml')))
  for (const f of lines(git('ls-files')))
    if (ruleOf(f).id === 'unclassified') problems.push(`${f} matches no rule in tools/ci/map.ts (so every pull request that touches it runs everything)`)

  return problems
}

const eq = (a: unknown, b: unknown, what: string): void => {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${what}: ${JSON.stringify(a)} is not ${JSON.stringify(b)}`)
}
/** The decisions a set of changed files turns on. */
const decisionsOn = (files: string[]): Decision[] => {
  const d = planOf(files).decisions

  return DECISION_IDS.filter(id => d[id])
}

/**
 * Text from an upload, shown as it is and never as Markdown: one code block whose fence is longer than any run of
 * backticks in the text, so nothing in it can close the block and become a link, an image, HTML or a mention.
 * @param upload the text
 * @returns the block
 */
export function fenced(upload: string): string {
  const longest = Math.max(0, ...(upload.match(/`+/g) ?? []).map(run => run.length))
  const fence = '`'.repeat(Math.max(3, longest + 1))

  return `${fence}text\n${upload.replace(/\n$/, '')}\n${fence}\n`
}

function selfTest(): void {
  const GATE_TESTS = ['gate', 'tests', 'plugin_tests']
  const ALL = ['gate', 'tests', 'plugin_tests', 'perf', 'readme', 'site', 'nightly']
  // Changed files and the decisions they turn on: every rule at least once.
  const fixtures: [string[], string[]][] = [
    [['docs/development/testing.md'], ['docs']],
    [['CONTRIBUTING.md', 'LICENSE', '.diagram-design/flow.json'], ['docs']],
    [['docs/design/history/cockpit.png'], ['docs']],
    [['.github/rulesets/main.json'], ['settings']],
    [['.github/CODEOWNERS', '.github/ISSUE_TEMPLATE/bug.yml', '.github/ISSUE_TEMPLATE/config.yml', '.github/dependabot.yml'], ['settings']],
    // The labels: a repo setting, and data the gate's ci.ts --check reads, so the gate runs.
    [['.github/labels.yml'], ['gate']],
    [['.github/pull_request_template.md'], ['docs', 'settings']],
    [
      ['.github/rulesets/tags.json', 'docs/development/ci.md'],
      ['docs', 'settings']
    ],
    [['.github/actionlint.yaml'], ALL],
    [
      ['.github/rulesets/main.json', 'hooks/register.tsx'],
      [...GATE_TESTS, 'perf', 'site', 'nightly']
    ],
    [['README.md'], ['docs', 'readme', 'site']],
    [['CHANGELOG.md'], ['docs', 'site']],
    [['statusline/render.ts'], ['gate', 'tests', 'perf', 'site', 'nightly']],
    [['docs/assets/readme/hero.svg'], ['docs', 'readme']],
    [['docs/design/brand/ghostframe-wordmark-white.svg'], ['docs', 'readme', 'site']],
    // A workflow's own file runs that workflow's jobs and the gate's lint, never another workflow's.
    [['.github/workflows/ci.yml'], ['gate', 'docs', 'settings', 'tests', 'plugin_tests', 'readme', 'site']],
    [['.github/workflows/performance.yml'], ['gate', 'perf', 'nightly']],
    [['.github/workflows/benchmarks.yml'], ['gate', 'nightly']],
    [['.github/workflows/pr.yml'], ['gate']],
    [['.github/workflows/release.yml', '.github/workflows/scorecard.yml'], ['gate']],
    [['.github/actions/setup/action.yml'], ALL],
    [['mise.toml'], ALL],
    [['tools/bun.lock'], ALL],
    [['tools/package.json'], ALL],
    [['tsconfig.base.json'], ALL],
    [['tools/oxlint.config.ts'], ALL],
    [['.gitattributes'], ALL],
    [['release-please-config.json'], ALL],
    [['tools/ci/map.ts'], ALL],
    [['a-new-top-level-file.toml'], ALL],
    [['.claude-plugin/plugin.json'], [...GATE_TESTS, 'perf', 'readme', 'site', 'nightly']],
    [['hooks/shared/range.ts'], [...GATE_TESTS, 'perf', 'readme', 'site', 'nightly']],
    [['hooks/register.ts'], [...GATE_TESTS, 'perf', 'site', 'nightly']],
    [['hooks/cockpit/NOTES.md'], [...GATE_TESTS, 'perf', 'site', 'nightly']],
    [['.claude-plugin/marketplace.json'], [...GATE_TESTS, 'perf', 'nightly']],
    [['docs/guide/compatibility.md'], ['docs', 'site']],
    [['docs/development/releases/1.1.0.md'], ['docs', 'site']],
    [['types/claude-code.d.ts'], GATE_TESTS],
    [['statusline/io.ts'], ['gate', 'tests', 'perf', 'site', 'nightly']],
    [['tests/cockpit/work.test.tsx'], GATE_TESTS],
    [['tests/bench/session.bench.tsx'], [...GATE_TESTS, 'perf', 'nightly']],
    [['tools/bench/compare.ts'], ['gate', 'perf', 'nightly']],
    [
      ['tools/perf/probe/hooks/register.ts', 'tools/live/session.ts'],
      ['gate', 'perf', 'nightly']
    ],
    [['tools/scripts/readme-art.ts'], ['gate', 'readme']],
    [['tools/scripts/boundaries.ts'], ['gate']],
    [['tools/dist/manifest.json'], ['gate']],
    [['site/src/pages/index.astro'], ['gate', 'site']],
    [
      ['docs/a.md', 'statusline/main.ts'],
      ['gate', 'tests', 'perf', 'site', 'nightly']
    ],
    [[], []]
  ]

  for (const [files, want] of fixtures) eq(decisionsOn(files), want, `plan of ${files.join(', ') || 'nothing'}`)
  const hit = new Set(fixtures.flatMap(([files]) => files.map(f => ruleOf(f).id)))

  for (const r of RULES) if (!hit.has(r.id)) throw new Error(`rule ${r.id} has no fixture`)
  eq(planOf([], 'a push run').decisions.perf, true, 'a push runs everything')
  eq(planOf([], 'a push run').decisions.docs, false, 'everything: the gate checks the docs, the Docs job skips')

  const docsOnly = planOf(['README.md'])
  const gate = jobOf('check')

  eq(runsIn(gate, docsOnly), false, 'docs only: the gate skips')
  eq(reasonOf(gate, docsOnly).includes('this change touches none of'), true, 'docs only: the skip says why')
  eq(
    reasonOf(jobOf('settings'), planOf([], 'a push run')),
    'the Quality gate formats the repo settings here',
    'everything: Repo settings says the gate does its work'
  )
  eq(reasonOf(jobOf('settings'), planOf(['hooks/register.tsx'])), 'the Quality gate formats the repo settings here', 'code: the same')
  eq(reasonOf(jobOf('settings'), docsOnly).includes('this change touches none of settings'), true, 'docs only: Repo settings skips for want of settings')
  eq(localOf(jobOf('docs'), docsOnly), 'mise run ci:run -- docs', 'docs only: the Docs job runs here as ci:run')
  eq(localOf(jobOf('tests'), planOf(['statusline/io.ts'])), 'mise run ci:run -- tests', 'the status line alone: its specs run')

  // A matrix job is a row per label, as GitHub shows a check per label; the site's jobs all run on a site change.
  const siteRows = lines(planText(planOf(['site/src/pages/index.astro']))).filter(l => l.startsWith('| Website '))

  eq(
    siteRows.map(l => l.split(' | ').slice(0, 2).join(' | ')),
    [
      '| Website build | yes',
      '| Website browser tests · 1 of 3 | yes',
      '| Website browser tests · 2 of 3 | yes',
      '| Website browser tests · 3 of 3 | yes',
      '| Website Lighthouse · Mobile | yes',
      '| Website Lighthouse · Desktop | yes'
    ],
    'plan: the website build, a browser test row per third and a Lighthouse row per preset'
  )
  eq(siteRows[1]?.endsWith('`mise run ci:run -- site-e2e` |'), true, 'plan: a browser test row runs its job here')
  eq(siteRows[5]?.endsWith('`mise run ci:run -- site-lighthouse` |'), true, 'plan: a matrix row runs its job here')

  const report = reportOf(docsOnly, { changes: 'success', check: 'skipped', docs: 'failure', tests: 'skipped', dependencies: 'success' }, 'https://x/runs/42')

  eq(report.startsWith('## CI'), true, 'report: its heading first')
  eq(report.includes('**CI failed:** Docs and links.'), true, 'report: names the failed job')
  eq(report.includes('reproduce with `mise run ci:run -- docs`'), true, 'report: the local command')
  eq(report.includes('`gh run view 42 --log-failed`'), true, 'report: where the first errors are')
  eq(reportOf(docsOnly, { changes: 'success', check: 'skipped', docs: 'success' }, 'u').includes('**CI passed.**'), true, 'report: passed')
  eq(reportOf(undefined, { changes: 'failure' }, 'u').includes('The change detection failed'), true, 'report: no plan')

  eq(
    ciDataFor(planOf(['statusline/io.ts']), {
      changes: 'success',
      check: 'failure',
      docs: 'skipped',
      settings: 'skipped',
      site: 'success',
      'site-e2e': 'success',
      'site-lighthouse': 'success',
      tests: 'success',
      dependencies: 'success'
    }),
    {
      passed: false,
      failed: [{ name: 'Lint, types and format', local: 'mise run ci:run -- check' }],
      // The site's privacy fact scans statusline/, so the website's jobs run too.
      areas: ['perf', 'site', 'statusline'],
      ran: [
        'Lint, types and format',
        'Test suite',
        'Website build',
        'Website browser tests',
        'Website Lighthouse',
        'Dependency review',
        'Title format',
        'Benchmark budgets'
      ],
      skipped: ['Docs and links', 'Repo settings'],
      shared: []
    },
    'ci data: the failure with its command, the areas, what ran and skipped'
  )
  eq(ciDataFor(planOf(['mise.toml', 'README.md']), { changes: 'success' }).shared, ['mise.toml'], 'ci data: the shared file that ran everything')
  eq(ciDataOf(ciDataFor(docsOnly, { changes: 'success' })) !== undefined, true, 'ci data: what the CI job writes, the comment reads')
  commentSelfTest(eq)
  eq(
    scriptsIn('bun tools/bench/check.ts --main "$m" && bash scripts/x.sh; bun run --cwd tools lint'),
    ['tools/bench/check.ts', 'scripts/x.sh'],
    'scripts: the files a command runs'
  )
  eq(importsOf('tools/ci/ci.ts').includes('tools/bench/budgets.ts'), true, 'imports: followed into tools/bench (comment.ts reads the budgets)')
  eq(sparseHas(['/tools/ci/', '/mise.toml'], 'tools/bench/budgets.ts'), false, 'sparse: a folder left out')
  eq(sparseHas(['/tools/ci/', '/mise.toml'], 'tools/ci/map.ts') && sparseHas(['/mise.toml'], 'mise.toml'), true, 'sparse: a folder and a file kept')

  const failure = failureOf(
    'check',
    { id: 'lint', name: 'Lint TypeScript', run: 'bun run lint' },
    'ok line\nsrc/a.ts:3 error: no-unused\n 12 pass\n 0 fail\n',
    1
  )

  eq(failure.includes('src/a.ts:3 error: no-unused') && !failure.includes('0 fail'), true, 'failure: the error lines, not the pass counts')
  eq(failure.includes('`mise run ci:run -- check`'), true, 'failure: the job to rerun')
  eq(
    failureOf(
      'check',
      { id: 'actionlint', name: 'Lint workflows', run: 'if [ -n "$GITHUB_ACTIONS" ]; then actionlint -format x; fi', repro: 'actionlint' },
      'e: error',
      1
    ).includes('Reproduce: `actionlint`'),
    true,
    'failure: the local command, not the CI-only one'
  )
  const block = fenced('[x](https://example.invalid) ![i](https://example.invalid/a.png) <img src=x> @someone\n````\n# heading')

  eq(block.startsWith('`````text\n') && block.endsWith('\n`````\n'), true, 'fenced: a fence longer than the text`s longest backtick run')
  eq(block.split('\n').filter(l => /^`{3,}/.test(l)).length, 3, 'fenced: the text`s own run stays inside the block')
  // gh's output: past Node's default 1 MiB it is read whole, and a spawn error is named, never blank.
  eq(
    runProgram(process.execPath, ['-e', 'process.stdout.write("x".repeat(2 * 1024 * 1024))']).length,
    2 * 1024 * 1024,
    'runProgram: output past 1 MiB, read whole'
  )
  let spawnError = ''
  try {
    runProgram('gf-no-such-program', ['api'])
  } catch (e) {
    spawnError = e instanceof Error ? e.message : String(e)
  }
  eq(spawnError.includes('ENOENT'), true, `runProgram: a spawn error is named (${spawnError})`)

  // Tools: a job's commands, mise tasks opened up, call only the pinned tools its setup lists.
  const tasks: MiseTasks = {
    root: { 'lint-docs': { run: 'rumdl check . && lychee --offline x.md' }, 'lint-js': { run: 'git ls-files' } },
    site: { build: { run: ['astro build'] }, links: { depends: ['build'], run: 'lychee --offline dist' }, check: { run: [{ tasks: ['links'] }] } }
  }
  const pinned = ['bun', 'hk', 'lychee', 'rumdl', 'zizmor']
  eq(toolsMissing(['bun'], commandsOf('mise run lint-js', tasks), pinned), [], 'tools: a task that calls no pinned tool needs none')
  eq(toolsMissing(['bun', 'lychee'], commandsOf('mise run lint-docs', tasks), pinned), ['rumdl'], 'tools: a task calling a tool the job lacks')
  eq(toolsMissing(['bun'], commandsOf('mise -C site run check', tasks), pinned), ['lychee'], 'tools: through a site task and its depends')
  eq(toolsMissing(['bun'], ['bun tools/x.ts --hk-off', 'zizmor-like'], pinned), [], 'tools: a name inside another word is no call')
  eq(toolsMissing(['bun'], ['zizmor --offline .github'], pinned), ['zizmor'], 'tools: a direct call')
  // A task's own `tools` (site/mise.toml's deploy tasks pin Node) are tools too: the job's setup lists each as name@version.
  const pinning: MiseTasks = {
    root: {},
    site: { build: { run: 'astro build' }, 'deploy-check': { depends: ['build'], tools: { node: '24.22.3' }, run: 'bun build/deploy/deploy.ts --dry-run' } }
  }
  const taskTools = new Set<string>()
  commandsOf('mise -C site run deploy-check', pinning, taskTools)
  eq([...taskTools], ['node@24.22.3'], 'tools: a task-level tool, as name@version')

  // Every website job reads the owner's origin from the one repository variable (ADR 0035).
  eq(
    siteOriginProblems([
      ['site', { env: { SITE_ORIGIN: '${{ vars.SITE_ORIGIN }}' } }],
      ['site-e2e', { env: {} }],
      ['site-deploy', { env: { SITE_ORIGIN: 'https://a.example.org' } }],
      ['tests', {}]
    ]),
    [
      'ci.yml: job site-e2e sets SITE_ORIGIN to (unset), not ${{ vars.SITE_ORIGIN }}',
      'ci.yml: job site-deploy sets SITE_ORIGIN to https://a.example.org, not ${{ vars.SITE_ORIGIN }}'
    ],
    'site origin: each website job, from the repository variable'
  )

  // The deploy job runs only on main, after the site gates, behind the owner's SITE_DEPLOY switch (ADR 0035): its
  // condition read literally from ci.yml, so a weakened one fails here, and never on a pull request.
  const deploy = field(field(Bun.YAML.parse(readFileSync(join(WORKFLOWS, 'ci.yml'), 'utf8')), 'jobs'), 'site-deploy')

  eq(list(field(deploy, 'needs')), ['changes', 'site', 'site-e2e', 'site-lighthouse'], 'deploy: needs the site gates')
  eq(
    text(field(deploy, 'if')),
    "github.ref == 'refs/heads/main' && (github.event_name == 'push' || github.event_name == 'workflow_dispatch') && vars.SITE_DEPLOY == 'on' && needs.site.result == 'success' && needs.site-e2e.result == 'success' && needs.site-lighthouse.result == 'success'",
    'deploy: runs only on main, after the site gates, behind SITE_DEPLOY'
  )
  eq(text(field(deploy, 'environment')), 'site', 'deploy: its secrets live in the site environment')
  eq(field(deploy, 'permissions'), { contents: 'read' }, 'deploy: reads the repo, nothing more')
  eq(field(deploy, 'concurrency'), { group: 'site-deploy', 'cancel-in-progress': false }, 'deploy: one at a time, the newer last')
  eq(JOBS.find(j => j.job === 'site-deploy')?.runs, 'never', 'deploy: never runs on a pull request')
  // The token reaches one step: no other step, no job env and no other job in the workflow reads a secret.
  const deploySteps = list(field(deploy, 'steps'))
  const deployStep = deploySteps.find(s => text(field(s, 'name')) === 'Deploy the site')
  eq(
    field(deployStep, 'env'),
    { CLOUDFLARE_API_TOKEN: '${{ secrets.CLOUDFLARE_API_TOKEN }}', CLOUDFLARE_ACCOUNT_ID: '${{ secrets.CLOUDFLARE_ACCOUNT_ID }}' },
    'deploy: the deploy step holds the two Cloudflare secrets'
  )
  eq(
    JSON.stringify(field(Bun.YAML.parse(readFileSync(join(WORKFLOWS, 'ci.yml'), 'utf8')), 'jobs')).match(/secrets\./g)?.length,
    JSON.stringify(field(deployStep, 'env')).match(/secrets\./g)?.length,
    'deploy: secrets. appears in ci.yml only in the deploy step’s env'
  )
  // `ci.ts step` runs any mapped job's step, the main-only deploy's too; `ci:run` still runs pull request jobs only.
  eq(stepOf('site-deploy', 'compare').id, 'compare', 'step: a main-only job’s step is found')
  eq(stepOf('site', 'build').run, 'mise -C site run build', 'step: a pull request job’s step is found')
  // A rerun of an older main run never deploys over a newer commit: the head check runs after the compare, before the upload.
  const ids = JOBS.find(j => j.job === 'site-deploy')?.steps?.map(s => s.id) ?? []
  eq(ids.slice(ids.indexOf('compare')), ['compare', 'head', 'deploy', 'deployed'], 'deploy: main’s head is checked before the upload')
  eq(
    JOBS.find(j => j.job === 'site-deploy')?.steps?.find(s => s.id === 'compare')?.run,
    'diff -rq site/dist site/dist-tested',
    'deploy: the compare names the files'
  )
  console.log('ci.ts self-test: ok')
}

if (import.meta.main) {
  const [cmd, ...rest] = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1]?.startsWith('--')))

  if (args.includes('--self-test')) {
    selfTest()
    await labelsSelfTest((a, b, what) => {
      if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${what}: ${JSON.stringify(a)} is not ${JSON.stringify(b)}`)
    })
    console.log('labels.ts self-test: ok')
  } else if (args.includes('--check')) {
    const problems = [...check(), ...(await labelProblems(labelConfigOf()))]

    for (const p of problems) console.log(`::error::${p}`)
    if (problems.length > 0) process.exit(1)
    console.log(`ci map: ok (${RULES.length} rules, ${JOBS.length} jobs, every tracked file claimed)`)
  } else if (cmd === 'plan' || cmd === 'run') {
    const base = argOf('--base') ?? 'origin/main'
    const plan = planOf(localFiles(base))

    console.log(`CI plan for this branch against ${base}:\n\n${planText(plan)}`)
    if (cmd === 'run') {
      const only = rest
      const jobs = (only.length > 0 ? only.map(jobOf) : PR_JOBS.filter(j => runsIn(j, plan))).filter(j => j.steps !== undefined || j.local !== undefined)
      const failed: string[] = []

      for (const job of jobs) {
        console.log(`\n== ${job.name}${job.job === 'tests' ? ` (on this system only; CI runs it on three)` : ''}`)
        const steps = job.steps?.filter(s => only.length > 0 || stepRuns(s, plan)) ?? [{ id: job.job, name: job.name, run: job.local ?? '' }]

        for (const s of steps) {
          // oxlint-disable-next-line eslint/no-await-in-loop -- one step after another, as CI runs them, each output whole
          if ((await runStep(job.job, s)) !== 0) failed.push(`${job.job} ${s.id}`)
        }
      }
      console.log(failed.length === 0 ? '\nci:run: every step passed.' : `\nci:run: failed: ${failed.join(', ')}`)
      process.exit(failed.length === 0 ? 0 : 1)
    }
  } else if (cmd === 'settings') {
    const problems = settingsProblems()

    for (const p of problems) console.log(`::error::${p}`)
    if (problems.length > 0) process.exit(1)
    console.log('repo settings: every file parses and is formatted')
  } else if (cmd === 'step') {
    const [jobId = '', stepId = ''] = rest

    process.exit(await runStep(jobId, stepOf(jobId, stepId)))
  } else if (cmd === 'github') {
    const plan = githubPlan()
    const out = process.env['GITHUB_OUTPUT']
    const shown = planText(plan)

    console.log(shown)
    if (out !== undefined) appendFileSync(out, `${DECISION_IDS.map(d => `${d}=${plan.decisions[d]}`).join('\n')}\n`)
    const summary = process.env['GITHUB_STEP_SUMMARY']

    if (summary !== undefined) appendFileSync(summary, `## What CI runs\n\n${shown}\n`)
  } else if (cmd === 'report') {
    const needs: unknown = JSON.parse(process.env['NEEDS'] ?? '{}')
    const results = Object.fromEntries(entries(needs).map(([j, n]) => [j, text(field(n, 'result'))]))
    // The same plan the change-detection job made, from the same commits.
    const plan = results['changes'] === 'success' ? githubPlan() : undefined
    const runUrl = `${process.env['GITHUB_SERVER_URL']}/${process.env['GITHUB_REPOSITORY']}/actions/runs/${process.env['GITHUB_RUN_ID']}`
    const report = reportOf(plan, results, runUrl)
    const out = argOf('--out')

    console.log(report)
    if (out !== undefined) writeFileSync(out, JSON.stringify(ciDataFor(plan, results)))
    const summary = process.env['GITHUB_STEP_SUMMARY']

    // It reports and never decides: the CI job's verdict step reads the results itself.
    if (summary !== undefined) appendFileSync(summary, `${report}\n`)
  } else if (cmd === 'comment') {
    const kind = argOf('--kind')
    const data = argOf('--data')
    const old = argOf('--old')
    const repoUrl = argOf('--repo-url')

    if ((kind !== 'ci' && kind !== 'performance') || data === undefined || repoUrl === undefined) {
      throw new Error('usage: ci.ts comment --kind <ci|performance> --data <file> --repo-url <url> [--report-url <url>] [--old <file>]')
    }
    const state: State = stateOf(old !== undefined && existsSync(old) ? readFileSync(old, 'utf8') : undefined)
    const raw: unknown = JSON.parse(readFileSync(data, 'utf8'))

    if (kind === 'ci') {
      const ci = ciDataOf(raw)

      if (ci === undefined) throw new Error("the CI upload is not the CI job's data")
      state.ci = ci
    } else {
      const performance = perfDataOf(raw, argOf('--report-url') ?? '')

      if (performance === undefined) throw new Error("the Performance upload is not the check's summary")
      state.performance = performance
    }
    process.stdout.write(render(state, repoUrl))
  } else if (cmd === 'labels' || cmd === 'labels-sync') {
    const repo = argOf('--repo')

    if (repo === undefined || !/^[\w.-]+\/[\w.-]+$/.test(repo))
      throw new Error('usage: ci.ts labels --repo <owner/name> (--pr <n> [--assign] | --all) | labels-sync --repo <owner/name>')
    const config = labelConfigOf()

    if (cmd === 'labels-sync') {
      const had = ghJson(['api', '--paginate', '--slurp', `repos/${repo}/labels?per_page=100`])
      const labels = (Array.isArray(had) ? had.flat() : []).map(l => ({
        name: text(field(l, 'name')),
        color: text(field(l, 'color')),
        description: text(field(l, 'description'))
      }))
      const sync = labelSync(labels, config)

      for (const l of sync.create) gh(['api', '--method', 'POST', `repos/${repo}/labels`, '--input', '-'], JSON.stringify(l))
      for (const l of sync.update)
        gh(
          ['api', '--method', 'PATCH', `repos/${repo}/labels/${encodeURIComponent(l.name)}`, '--input', '-'],
          JSON.stringify({ new_name: l.name, color: l.color, description: l.description })
        )
      for (const name of sync.remove) gh(['api', '--method', 'DELETE', `repos/${repo}/labels/${encodeURIComponent(name)}`])
      console.log(
        `labels: ${sync.create.length} created, ${sync.update.length} updated, ${sync.remove.length} deleted${sync.remove.length > 0 ? ` (${sync.remove.join(', ')})` : ''}`
      )
    } else {
      const pr = argOf('--pr')
      const isAll = args.includes('--all')

      if (!isAll && (pr === undefined || !/^\d+$/.test(pr))) throw new Error('usage: ci.ts labels --repo <owner/name> (--pr <n> [--assign] | --all)')
      // Every open pull request (the label set changed), or the one an event names.
      const open = isAll ? ghJson(['api', '--paginate', '--slurp', `repos/${repo}/pulls?state=open&per_page=100`]) : undefined
      const numbers = isAll ? (Array.isArray(open) ? open.flat() : []).map(p => String(field(p, 'number'))) : [pr ?? '']

      for (const n of numbers) {
        // oxlint-disable-next-line eslint/no-await-in-loop -- one pull request after another, each with its own few calls
        const got = ghJson(['api', `repos/${repo}/pulls/${n}`])
        const filesRaw = ghJson(['api', '--paginate', '--slurp', `repos/${repo}/pulls/${n}/files?per_page=100`])
        const files = (Array.isArray(filesRaw) ? filesRaw.flat() : []).map(f => ({
          path: text(field(f, 'filename')),
          additions: Number(field(f, 'additions') ?? 0),
          deletions: Number(field(f, 'deletions') ?? 0)
        }))
        const labelsRaw = field(got, 'labels')
        const has = Array.isArray(labelsRaw) ? labelsRaw.map(l => text(field(l, 'name'))) : []
        // A bot (release-please, Dependabot) is not a User; its pull request is skipped, and loses any labeller label.
        const author = field(got, 'user')
        const isBot = text(field(author, 'type')) !== 'User'
        const wanted = labelsFor(
          // oxlint-disable-next-line eslint/no-await-in-loop -- as above
          { title: await titleOf(text(field(got, 'title'))), files, body: text(field(got, 'body')), isBot },
          config
        )
        const change = labelChange(has, wanted, config)

        if (change.add.length > 0) gh(['api', '--method', 'POST', `repos/${repo}/issues/${n}/labels`, '--input', '-'], JSON.stringify({ labels: change.add }))
        for (const name of change.remove) gh(['api', '--method', 'DELETE', `repos/${repo}/issues/${n}/labels/${encodeURIComponent(name)}`])
        console.log(
          `#${n}: ${wanted.join(', ') || 'no labels'}${change.add.length > 0 ? `; added ${change.add.join(', ')}` : ''}${change.remove.length > 0 ? `; removed ${change.remove.join(', ')}` : ''}`
        )

        // The author, assigned once, when the pull request opens; never a bot.
        if (!isAll && args.includes('--assign') && !isBot) {
          gh(['api', '--method', 'POST', `repos/${repo}/issues/${n}/assignees`, '--input', '-'], JSON.stringify({ assignees: [text(field(author, 'login'))] }))
          console.log(`#${n}: assigned to ${text(field(author, 'login'))}`)
        }
      }
    }
  } else if (cmd === 'fence') {
    // The Performance run's full report, uploaded by the pull request's run, as the CI app's check run shows it.
    const file = argOf('--in')

    if (file === undefined) throw new Error('usage: ci.ts fence --in <file>')
    process.stdout.write(fenced(readFileSync(file, 'utf8')))
  } else if (cmd === 'markers') {
    // The markers the comment workflow finds the one comment by, one per line.
    console.log([MARKER, ...OLD_MARKERS].join('\n'))
  } else {
    throw new Error(
      'usage: ci.ts plan | run [job…] | step <job> <id> | settings | github | report | comment | fence | labels | labels-sync | --check | --self-test'
    )
  }
}
