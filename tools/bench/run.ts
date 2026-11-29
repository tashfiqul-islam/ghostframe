// The benchmark suite (docs/development/performance.md): runs the harness benchmark over the long-session fixture,
// the status line's timings and, with --live, the real session; then holds every number to its budget
// (tools/bench/budgets.ts) and prints the report. It reports and exits 0 unless --strict, where a broken budget
// exits 1.
//
//   bun tools/bench/run.ts                     harness and status line
//   bun tools/bench/run.ts --live [--memory]   and the real session (and its ten-minute memory run)
//   bun tools/bench/run.ts --strict            exit 1 when a budget breaks
//   --harness-log <file>, --live-log <file>      judge the output of runs already made instead of running them
//   --plugin <dir>    measure the plugin (manifest, hooks, types, statusline) in another checkout with this harness
//   --on-only         the harness's Cockpit-on configs alone, and the status line's installed script alone (Bun, Node)
//   --bun-only        with --on-only, the status line on Bun alone (the check passes it when main's runs on Bun only)
//   --report <file>   also write the report's JSON there
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { BUDGETS, CI_HEADROOM, limitOf, shortName, type BudgetName, type NameParts } from './budgets.ts'
import { buildRepo } from './fixtures.ts'
import { runInRoot } from './root.ts'
import { BUN_FORM, measureStatusline, NODE_FORM } from './statusline.ts'

const REPO = resolve(import.meta.dirname, '..', '..')
const args = process.argv.slice(2)
const isCi = process.env['CI'] === 'true'
const argOf = (name: string): string | undefined => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined)
const harnessLog = argOf('--harness-log')
const liveLog = argOf('--live-log')
const plugin = resolve(argOf('--plugin') ?? REPO)
const isOnOnly = args.includes('--on-only')

type Hook = { hook: string; calls: number; p50: number; p95: number; max: number; total: number; overlapped: number; perSec: number; samples?: number[] }
type Phase = { config: string; phase: string; wallMs: number; hooks: Hook[] } & Record<string, unknown>

/** Every `BENCH {…}` line a run printed, parsed. */
const benchLines = (output: string): Record<string, unknown>[] =>
  output
    .split('\n')
    .filter(l => l.startsWith('BENCH '))
    .map(l => JSON.parse(l.slice(6)) as Record<string, unknown>)

/**
 * One budget checked: the measure, its value, the limit, and whether it held. A measure taken from samples also keeps
 * them, and the quantile its value is when not the p95, so tools/bench/compare.ts can pool them over the runs instead
 * of trusting one run's. `short` is the name the pull request comment shows (budgets.ts, shortName).
 */
type Check = {
  budget: BudgetName
  measure: string
  short: string
  value: number | null
  limit: number
  /** The budget's unit, so main's rater can show a budget it does not know yet (tools/bench/compare.ts). */
  unit: string
  ok: boolean
  samples?: number[]
  quantile?: number
}

const checks: Check[] = []
const check = (budget: BudgetName, measure: string, parts: NameParts, value: number | null, samples?: number[], quantile?: number): void => {
  const limit = limitOf(budget, isCi)

  checks.push({
    budget,
    measure,
    short: shortName(budget, parts),
    value,
    limit,
    unit: BUDGETS[budget].unit,
    ok: value !== null && Number.isFinite(value) && value <= limit,
    ...(samples === undefined ? {} : { samples }),
    ...(quantile === undefined ? {} : { quantile })
  })
}

// The harness: the long session, Cockpit on and off.
const harness =
  harnessLog === undefined
    ? runInRoot(
        ['tests/bench/session.bench.tsx', 'tests/bench/only.ts'],
        {},
        plugin,
        isOnOnly ? { 'tests/bench/only.ts': "export const ONLY: readonly string[] = ['on-280x70', 'on-120x40']\n" } : {}
      )
    : { status: 0, output: readFileSync(harnessLog, 'utf8'), root: mkdtempSync(join(tmpdir(), 'ghostframe-bench-')) }
const phases = benchLines(harness.output) as Phase[]

if (harness.status !== 0)
  console.log(
    `harness benchmark exited ${harness.status}:\n${harness.output
      .split('\n')
      .filter(l => /\(fail\)|Error/.test(l))
      .slice(0, 10)
      .join('\n')}`
  )
const phaseOf = (config: string, name: string): Phase | undefined => phases.find(p => p.config === config && p.phase === name)
const hookOf = (p: Phase | undefined, hook: string): Hook | undefined => p?.hooks.find(h => h.hook === hook)

// The Cockpit-on configs tests/bench/session.bench.tsx draws, and their terminal widths.
for (const { config, columns } of [
  { config: 'on-280x70', columns: 280 },
  { config: 'on-120x40', columns: 120 }
]) {
  const keys = phaseOf(config, 'keystroke')
  const band = hookOf(keys, 'ui.render AbovePrompt')?.samples
  const hint = hookOf(keys, 'ui.render PromptHint')?.samples

  // Each key draws the band and the hint once, in that order: the i-th of each is the same key's.
  check(
    'keystroke',
    `${config}: AbovePrompt + PromptHint p95 per key`,
    { columns },
    keys === undefined ? null : (hookOf(keys, 'ui.render AbovePrompt')?.p95 ?? 0) + (hookOf(keys, 'ui.render PromptHint')?.p95 ?? 0),
    band !== undefined && hint !== undefined && band.length === hint.length ? band.map((b, i) => b + (hint[i] ?? 0)) : undefined
  )
  for (const h of phaseOf(config, 'redraw-unchanged')?.hooks.filter(x => x.hook.startsWith('ui.render ')) ?? []) {
    check('unchangedRow', `${config}: ${h.hook} unchanged, p95`, { subject: h.hook, columns }, h.p95, h.samples)
  }
  const pane = hookOf(phaseOf(config, 'pane'), 'ui.render Pane')

  check('pane', `${config}: ui.render Pane p95`, { columns }, pane?.p95 ?? null, pane?.samples)
  for (const name of ['stream', 'turn-step']) {
    for (const h of phaseOf(config, name)?.hooks.filter(x => x.hook === 'turn.step' || x.hook === 'turn.complete' || x.hook.startsWith('tool.call')) ?? []) {
      check(
        'eventHook',
        `${config} ${name}: ${h.hook} p95`,
        { subject: h.hook, phase: name, columns },
        h.calls > h.overlapped ? h.p95 : null,
        h.calls > h.overlapped ? h.samples : undefined
      )
    }
  }
}

// One turn of 300 calls (on-280x70 only): the last 20 calls' tool.call, and the turn's turn.complete.
for (const [name, hook] of [
  ['long-turn', 'tool.call'],
  ['long-turn-end', 'turn.complete']
] as const) {
  const p = phaseOf('on-280x70', name)
  const h = p?.hooks.find(x => (hook === 'tool.call' ? x.hook.startsWith('tool.call') : x.hook === hook))
  const subject = hook === 'tool.call' ? 'tool.call at call 300' : 'turn.complete after 300 calls'

  check(
    'longTurn',
    `on-280x70 ${name}: ${subject} p95`,
    { subject, columns: 280 },
    h !== undefined && h.calls > h.overlapped ? h.p95 : null,
    h !== undefined && h.calls > h.overlapped ? h.samples : undefined
  )
}

// The status line: the script `/ghostframe-statusline install` copies, on Bun and on Node, cold and warm, in each repo.
// BENCH_REPO is the 40,000-file fixture, built here first on a fresh checkout (a no-op when it is already built), since
// git runs in it.
const bigRepo = process.env['BENCH_REPO']

if (bigRepo !== undefined && !args.includes('--no-statusline')) buildRepo(bigRepo)
const statusline = args.includes('--no-statusline')
  ? []
  : await measureStatusline(
      [REPO, ...(bigRepo === undefined ? [] : [bigRepo])],
      plugin,
      isOnOnly ? [BUN_FORM, ...(args.includes('--bun-only') ? [] : [NODE_FORM])] : undefined
    )
// Named by kind, not path, so a comparison of two checkouts lines the same measure up.
const repoName = (repo: string): string => (repo === bigRepo ? 'the 40,000-file repo' : 'this repo')
const formBudgets: [string, BudgetName][] = [
  [BUN_FORM, 'statusline'],
  [NODE_FORM, 'statuslineNode']
]

for (const [form, budget] of formBudgets) {
  for (const s of statusline.filter(x => x.form === form)) {
    check(budget, `${s.form}, cold p50 (${repoName(s.repo)})`, { phase: 'cold', detail: repoName(s.repo) }, s.coldP50, s.cold, 0.5)
    check(budget, `${s.form}, warm p50 (${repoName(s.repo)})`, { phase: 'warm', detail: repoName(s.repo) }, s.warmP50, s.warm, 0.5)
  }
}

// The real session.
type Live = { mode: string; size: string; repo: string; error?: string } & Record<string, number | null>
let live: Live[] = []
let memory: { mode: string; growthMb: number }[] = []

if (args.includes('--live') || liveLog !== undefined) {
  const text =
    liveLog === undefined
      ? Bun.spawnSync([process.execPath, join(import.meta.dirname, 'live.ts'), ...(args.includes('--memory') ? ['--memory'] : [])], {
          stdout: 'pipe',
          stderr: 'pipe'
        }).stdout.toString()
      : readFileSync(liveLog, 'utf8')
  const lines = benchLines(text)

  live = lines.filter(l => 'live' in l).map(l => l['live'] as Live)
  memory = lines.filter(l => 'memory' in l).map(l => l['memory'] as { mode: string; growthMb: number })
  for (const on of live.filter(l => l.mode === 'on' && l.error === undefined)) {
    const off = live.find(l => l.mode === 'off' && l.size === on.size && l.repo === on.repo && l.error === undefined)

    // Below 144 columns the pane opens only when asked (`/cockpit`, typed by the script), so its first draw is not the start's.
    if (Number(on.size.split('x')[0]) >= 144)
      check(
        'firstDraw',
        `${on.size} ${on.repo}: session start to the pane's first draw`,
        { detail: `${on.size} ${on.repo}` },
        on['sessionStartToPaneMs'] ?? null
      )
    if (off === undefined) continue
    check('idleCpu', `${on.size}: idle CPU over ghostframe off, % of a core`, { detail: on.size }, (on['idleCpuPct'] ?? 0) - (off['idleCpuPct'] ?? 0))
    check(
      'session',
      `${on.size}: scripted session CPU, on ÷ off`,
      { phase: 'scripted CPU', detail: on.size },
      (on['scriptCpuMs'] ?? 0) / Math.max(1, off['scriptCpuMs'] ?? 0)
    )
    check(
      'session',
      `${on.size}: streamed turn wall, on ÷ off`,
      { phase: 'streamed turn wall', detail: on.size },
      (on['streamWallMs'] ?? 0) / Math.max(1, off['streamWallMs'] ?? 0)
    )
  }
  for (const l of live.filter(x => x.error !== undefined))
    checks.push({
      budget: 'session',
      measure: `${l.mode} ${l.repo}: ${l.error}`,
      short: shortName('session', { phase: l.mode, detail: l.repo }),
      value: null,
      limit: BUDGETS.session.limit,
      unit: BUDGETS.session.unit,
      ok: false
    })
  const memOn = memory.find(x => x.mode === 'on')
  const memOff = memory.find(x => x.mode === 'off')

  if (memOn !== undefined && memOff !== undefined)
    check('memoryGrowth', 'growth, minute 1 to 10, over ghostframe off', { detail: 'minute 1 to 10' }, memOn.growthMb - memOff.growthMb)
}

const fmt = (n: number | null): string => (n === null ? 'n/a' : n >= 100 ? n.toFixed(0) : n.toFixed(2))

console.log(`\n## Budgets${isCi ? ` (CI: time budgets × ${CI_HEADROOM})` : ''}\n`)
console.log('| | budget | measure | value | limit |')
console.log('| --- | --- | --- | ---: | ---: |')
for (const c of checks) console.log(`| ${c.ok ? 'ok' : 'OVER'} | ${c.budget} | ${c.measure} | ${fmt(c.value)} | ${fmt(c.limit)} ${BUDGETS[c.budget].unit} |`)

const out = join(harness.root, 'bench-report.json')
writeFileSync(out, JSON.stringify({ isCi, checks, phases, statusline, live, memory }, null, 2))
const report = argOf('--report')

if (report !== undefined) writeFileSync(report, readFileSync(out))
console.log(`\n${checks.filter(c => !c.ok).length} of ${checks.length} over budget. Full numbers: ${out}`)
if ((process.env['GITHUB_STEP_SUMMARY'] ?? '') !== '') {
  writeFileSync(
    process.env['GITHUB_STEP_SUMMARY'],
    checks.map(c => `| ${c.ok ? '✅' : '❌'} | ${c.budget} | ${c.measure} | ${fmt(c.value)} | ${fmt(c.limit)} |`).join('\n'),
    { flag: 'a' }
  )
}
process.exit(args.includes('--strict') && checks.some(c => !c.ok) ? 1 : 0)
