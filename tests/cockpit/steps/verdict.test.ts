import { expect, test } from 'claude-code/testing'

import { isCheckCommand, isGateCommand, keyOf, negativeAnswer, passesGate } from '../../../hooks/cockpit/steps/failures'
import { endLaunched, endTurn, failureCounts, newLog, newTurn, noteSaid, receiptOf, settleStep, startStep } from '../../../hooks/cockpit/steps/log'
import { receiptRow } from '../../../hooks/cockpit/rows/left'
import { receiptCounts } from '../../../hooks/cockpit/rows/receipt'
import { TOKEN } from '../../../hooks/shared/look/palette'
import { parseTests } from '../../../hooks/shared/calls/tests'
import { TEST_CMD } from '../../../hooks/shared/calls/describe'
import type { Receipt, StepLog } from '../../../types'

// The receipt's verdict (13.1, 7.12): a turn is FAILED only when its work failed: a check still failing (a test, a
// build, a lint, a type check), an agent that failed, or the turn ending in an error. Any other failure left unfixed
// (a `cp` to a wrong path, a `head` on a missing file, a `gh` query exiting 1, an edit abandoned for another way) is a
// failed step: the turn is DONE and the receipt counts `n failed steps` in `warn`. Seen live: turns whose work landed
// ended `FAILED · 1 still failing` on a `git fetch` blip or a `Get-ChildItem … | Where-Object …` that found nothing.

const PROJECT = 'D:\\Projects\\ghostframe'
type Call = { tool: string; input: Record<string, unknown>; outcome: Record<string, unknown> }
const bash = (command: string, outcome: Record<string, unknown>): Call => ({ tool: 'Bash', input: { command }, outcome })
const pwsh = (command: string, outcome: Record<string, unknown>): Call => ({ tool: 'PowerShell', input: { command }, outcome })
const edit = (file_path: string, outcome: Record<string, unknown>): Call => ({ tool: 'Edit', input: { file_path, old_string: 'a', new_string: 'b' }, outcome })
const exit = (code: number, text = '') => ({ isError: true as const, text: `Exit code ${code}${text.length > 0 ? `\n${text}` : ''}` })
const ok = (stdout = '') => ({ result: { stdout, stderr: '' } })
const EDITED = { result: { structuredPatch: [{ lines: ['+a', '-b'] }] }, text: 'ok' }
const NO_MATCH_EDIT = { isError: true as const, text: '<tool_use_error>String to replace not found in file.</tool_use_error>' }
const RED = exit(1, ' 12 pass\n 2 fail')
const GREEN = ok(' 14 pass\n 0 fail')

/** One typed turn of these calls, in order. */
function turn(calls: readonly Call[]): StepLog {
  let log = newTurn(newLog(null, null), 't1', 0)

  for (const [i, c] of calls.entries()) {
    log = startStep(log, { id: `c${i}`, tool: c.tool, input: c.input, at: i * 1_000 }, PROJECT)
    log = settleStep(log, { id: `c${i}`, tool: c.tool, input: c.input, outcome: c.outcome, at: i * 1_000 + 500 })
  }

  return log
}

// The files FILES would list for these calls: the edits that landed (a shell step here changes none).
const filesOf = (calls: readonly Call[]) => new Set(calls.filter(c => c.tool === 'Edit' && c.outcome['isError'] !== true).map(c => c.input['file_path'])).size
const receipt = (calls: readonly Call[], isError = false) => receiptOf(endTurn(turn(calls), 0, false, 9_000, isError), filesOf(calls))
const text = (r: Receipt) =>
  receiptRow(receiptCounts(r), 120)
    .map(p => p.t)
    .join('')

test('7.12: work done, incidental steps failed and not retried: `✓ DONE · 3 failed steps`, the count in warn', () => {
  const r = receipt([
    edit('D:\\Projects\\ghostframe\\src\\width.ts', EDITED),
    bash('head -n 5 notes/missing.md', exit(1, 'head: cannot open')),
    bash('cp build/out.txt /tmp/nowhere/', exit(1, 'cp: cannot create')),
    bash('gh pr view 99 --json state', exit(1))
  ])

  expect(r).toMatchObject({ state: 'done', failures: 3, fixed: 0, stray: 3, open: [] })
  expect(text(r)).toMatch(/✓ {2}DONE {3}[⣀-⣿]+ {3}4 steps · 3 failed steps · 1 file$/)
  const row = receiptRow(receiptCounts(r), 120)
  expect(row.find(p => p.t === '3 failed steps')?.color).toBe(TOKEN.warn)
})

test('7.12: an abandoned edit is a failed step, not FAILED; the same edit fixed later is fixed (#62)', () => {
  expect(receipt([edit('D:\\Projects\\ghostframe\\src\\a.ts', NO_MATCH_EDIT), bash('bun run check', ok())])).toMatchObject({ state: 'done', stray: 1 })
  expect(receipt([edit('D:\\Projects\\ghostframe\\src\\a.ts', NO_MATCH_EDIT), edit('D:\\Projects\\ghostframe\\src\\a.ts', EDITED)])).toMatchObject({
    state: 'done',
    fixed: 1,
    stray: 0
  })
})

test('7.12: a red check left red is FAILED: `2 still failing` counts checks only, `1 failed step` the rest', () => {
  const r = receipt([
    bash('bun test tests/a.test.ts', RED),
    bash('mise run check', exit(1, 'oxlint: 3 errors')),
    bash('head -n 5 notes/missing.md', exit(1)),
    edit('D:\\Projects\\ghostframe\\src\\width.ts', EDITED)
  ])

  expect(r).toMatchObject({ state: 'failed', failures: 3, fixed: 0, stray: 1 })
  expect(r.open.map(o => o.subject)).toEqual(['bun test tests/a.test.ts', 'mise run check'])
  expect(text(r)).toMatch(/× {2}FAILED {3}[⣀-⣿]+ {3}4 steps · 2 still failing · 1 failed step · 1 file$/)
})

test('7.12: a turn that ended in an error is FAILED: `ended in an error`', () => {
  const r = receipt([edit('D:\\Projects\\ghostframe\\src\\width.ts', EDITED), bash('ls', ok('a'))], true)

  expect(r).toMatchObject({ state: 'failed', isError: true })
  expect(text(r)).toMatch(/× {2}FAILED {3}[⣀-⣿]+ {3}2 steps · ended in an error · 1 file$/)
})

test('7.12: red, then green on the same test file: `✓ DONE · 1 fixed`', () => {
  const r = receipt([bash('bun test tests/a.test.ts', RED), edit('D:\\Projects\\ghostframe\\src\\a.ts', EDITED), bash('bun test tests/a.test.ts', GREEN)])

  expect(r).toMatchObject({ state: 'done', fixed: 1, stray: 0 })
  expect(text(r)).toMatch(/✓ {2}DONE {3}[⣀-⣿]+ {3}3 steps · 1 fixed · 1 file$/)
})

test('7.12: a failed agent is FAILED', () => {
  let log = turn([])
  log = startStep(log, { id: 'a1', tool: 'Agent', input: { description: 'audit' }, at: 1_000 }, PROJECT)
  log = endLaunched(log, 'a1', true, 5_000)
  const r = receiptOf(endTurn(log, 0, false, 9_000), 0)

  expect(r.state).toBe('failed')
  expect(failureCounts(log.steps).open).toHaveLength(1)
})

test('7.12: narrow, `n failed steps` drops right after the files; the state word never drops', () => {
  const r = receipt([edit('D:\\Projects\\ghostframe\\src\\a.ts', EDITED), bash('head x.md', exit(1))])
  const at = (w: number) =>
    receiptRow(receiptCounts(r), w)
      .map(p => p.t)
      .join('')

  expect(at(120)).toMatch(/2 steps · 1 failed step · 1 file$/)
  expect(at(44)).toMatch(/2 steps · 1 failed step$/)
  expect(at(34)).toMatch(/DONE {3}[⣀-⣿]+ {3}2 steps$/)
})

test('7.12: a receipt kept before this rule (no `stray`) draws as it did: its open failures still failing', () => {
  const old = { ...receipt([bash('bun test a.test.ts', RED)]), stray: undefined } as unknown as Receipt

  expect(receiptCounts(old)).toMatchObject({ open: 1, stray: 0 })
})

for (const [what, command] of [
  ['tsc', 'npx tsc --noEmit'],
  ['a mise check task', 'mise run check'],
  ['a mise lint task', 'mise run lint:fix'],
  ['a package script', 'bun run typecheck'],
  ['npm test', 'npm test'],
  ['yarn build', 'yarn build'],
  ['cargo clippy', 'cargo clippy --all-targets'],
  ['go vet', 'go vet ./...'],
  ['dotnet build', 'dotnet build'],
  ['make', 'make all'],
  ['gradle', './gradlew build'],
  ['mvn', 'mvn -q verify'],
  ['eslint', 'eslint .'],
  ['oxlint', 'bunx oxlint --deny-warnings'],
  ['ruff', 'ruff check .'],
  ['mypy', 'mypy src'],
  ['pyright', 'pyright'],
  ['biome', 'biome check .'],
  ['prettier --check', 'prettier --check .'],
  ['deno check', 'deno check main.ts'],
  ['deno lint', 'deno lint'],
  ['actionlint', 'actionlint'],
  ['zizmor', 'zizmor .github/workflows'],
  ['Invoke-Pester', 'Invoke-Pester -Path tests'],
  ['a wrapped check', 'timeout 600 mise run check > g.log 2>&1'],
  ['a check after cd', 'cd D:\\Projects\\ghostframe && bun run check']
] as const) {
  test(`13.1: ${what} is a check: \`${command}\``, () => expect(isCheckCommand(command)).toBe(true))
}

for (const command of [
  'prettier --write .',
  'git fetch origin',
  'gh pr view 99',
  'cp a b',
  'head x',
  'bun run dev',
  'mise run ci:plan',
  'npm install',
  'git status'
]) {
  test(`13.1: not a check: \`${command}\``, () => expect(isCheckCommand(command)).toBe(false))
}

test('13.1: a shell check left red makes the turn FAILED; the same command run otherwise is a failed step', () => {
  expect(receipt([bash('cargo clippy', exit(101))]).state).toBe('failed')
  expect(receipt([bash('prettier --write .', exit(2))]).state).toBe('done')
})

// Searches that find nothing (13.1): exit 1 with nothing on stderr is "no match", not a failure and not a fix.
for (const [what, command] of [
  ['grep', 'grep -rn "TODO" src'],
  ['rg', 'rg -n TODO hooks'],
  ['git grep', 'git grep -n TODO'],
  ['a wrapped search', 'timeout 10 rg TODO'],
  ['a pipeline ending in a search', 'cat notes.md | grep -i todo'],
  ['a cd prefix, then a pipeline', 'cd D:\\Projects\\ghostframe && git log --oneline | grep -E "fix\\(cockpit\\)"']
] as const) {
  test(`13.1: bash, ${what} that found nothing is \`no match\`: \`${command}\``, () => expect(negativeAnswer(command, 1, '')).toBe('no match'))
}

for (const [what, command] of [
  ['Select-String', 'Select-String -Path hooks\\*.ts -Pattern TODO'],
  ['sls', 'sls TODO hooks\\a.ts'],
  ['findstr', 'findstr /s /i TODO *.ts'],
  ['a Where-Object pipeline', "Get-ChildItem -Recurse -Filter *.ts | Where-Object { $_.Name -like '*width*' }"],
  ['an assigned Where-Object pipeline', '$hits = Get-Content a.log | Where-Object { $_ -match "error" }'],
  ['a pipeline ending in Select-String', 'Get-Content a.log | Select-String -Pattern "error"']
] as const) {
  test(`13.1: PowerShell, ${what} that found nothing is \`no match\``, () => expect(negativeAnswer(command, 1, '', 'pwsh')).toBe('no match'))
}

test('13.1: a search that errs stays a failure: exit 2, or anything on stderr', () => {
  expect(negativeAnswer('grep -rn TODO src', 2, '')).toBeUndefined()
  expect(negativeAnswer('rg TODO', 1, 'rg: nope: No such file or directory')).toBeUndefined()
  expect(negativeAnswer('Select-String -Path x -Pattern y', 1, 'Cannot find path', 'pwsh')).toBeUndefined()
  // A search first, then something else: the exit is the last command's, not the search's.
  expect(negativeAnswer('grep -q x a.txt && cp a.txt b/', 1, '')).toBeUndefined()
})

test('13.1: a search with no match in a turn is a passing step: no failure, no fix, the turn DONE', () => {
  const r = receipt([
    bash('grep -rn "TODO" src', exit(1)),
    pwsh("Get-ChildItem -Recurse | Where-Object { $_.Name -like '*x*' }", exit(1)),
    bash('cat notes.md | grep -i todo', exit(1))
  ])

  expect(r).toMatchObject({ state: 'done', failures: 0, fixed: 0, stray: 0 })
  expect(turn([bash('rg TODO', exit(1))]).steps[0]?.result).toBe('no match')
})

// A test piped into a search (13.1): the pipeline's exit is the search's, so the runner's own summary decides.
test('13.1: a test piped into grep: a red run that exits 0 is failed, keyed on its test file', () => {
  const log = turn([bash('bun test tests/a.test.ts 2>&1 | grep -E "pass|fail"', ok(' 12 pass\n 2 fail'))])

  expect(failureCounts(log.steps).open).toEqual(['bun · test · tests/a.test.ts'])
  expect(log.steps[0]).toMatchObject({ result: '2 of 14 fail', mark: '✕' })
})

test('13.1: a test piped into grep: a green run that exits 1 passed, and fixes the red run of its file', () => {
  const r = receipt([
    bash('bun test tests/a.test.ts 2>&1 | grep -E "pass|fail"', ok(' 12 pass\n 2 fail')),
    bash('bun test tests/a.test.ts 2>&1 | grep -E "\\(fail\\)"', exit(1, ' 14 pass\n 0 fail'))
  ])

  expect(r).toMatchObject({ state: 'done', failures: 1, fixed: 1 })
})

test('13.1: a test piped into grep that filtered out the summary: the exit decides, a search`s exit 1 is no match', () => {
  expect(turn([bash('bun test tests/a.test.ts | grep "(fail)"', exit(1))]).steps[0]).toMatchObject({ result: 'no match', mark: '' })
  expect(receipt([bash('bun test tests/a.test.ts | grep "(fail)"', exit(2))]).state).toBe('failed')
})

test('13.1: a test run under `timeout` is a test step, and red-then-green ends DONE', () => {
  const r = receipt([bash('timeout 600 bun test tests/a.test.ts', RED), bash('bun test tests/a.test.ts', GREEN)])

  expect(r).toMatchObject({ state: 'done', fixed: 1 })
})

// The backtracking guard for this pattern runs under Bun, in tools/properties/describe.spec.ts: this sandbox's regex
// engine does not backtrack the way the hooks' runtime does.
test('13.1: `timeout` and its options before a test runner make a test step', () => {
  for (const cmd of ['timeout -k 5 60 bun test', 'timeout -s KILL 60 bun test', 'timeout -k5 60 bun test', 'timeout --preserve-status 60 bun test'])
    expect(TEST_CMD.test(cmd)).toBe(true)
  expect(TEST_CMD.test('timeout -k 5 60 ls tests')).toBe(false)
})

test('test summaries: deno test and go test are read', () => {
  expect(parseTests('ok | 12 passed | 0 failed (35ms)')).toEqual({ passed: 12, failed: 0, skipped: 0 })
  expect(parseTests('FAILED | 10 passed | 2 failed (40ms)')).toEqual({ passed: 10, failed: 2, skipped: 0 })
  expect(parseTests('ok  \texample.com/a\t0.012s\nFAIL\texample.com/b\t0.020s')).toEqual({ passed: 1, failed: 1, skipped: 0 })
})

test('8.2: the head card`s subtitle names the first failed step, never the `n failed steps` its stats row already counts', () => {
  const log = endTurn(
    turn([
      edit('D:\\Projects\\ghostframe\\src\\width.ts', EDITED),
      bash('head -n 5 notes/missing.md', exit(1, 'head: cannot open')),
      bash('cp build/out.txt /tmp/nowhere/', exit(1, 'cp: cannot create'))
    ]),
    0,
    false,
    9_000
  )
  const first = log.steps[1]

  expect(log.last?.state).toBe('done')
  expect(log.last?.story).not.toMatch(/failed step/)
  expect(log.last?.story).toBe(`${first?.kind} ${first?.subject} failed`)
})

test('8.2: the head card`s subtitle is the reply`s first sentence, never the `n steps` or `n fixed` its stats row counts', () => {
  const said = (log: StepLog) => noteSaid(log, 'The width table is fixed. Two cases were off by one.\nMore below.')
  const plain = endTurn(said(turn([bash('git status', ok()), bash('git diff', ok())])), 0, false, 9_000)
  const fixed = endTurn(said(turn([bash('bun test tests/width.test.ts', RED), bash('bun test tests/width.test.ts', GREEN)])), 0, false, 9_000)

  expect(plain.last?.story).toBe('The width table is fixed.')
  expect(fixed.last?.story).toBe('The width table is fixed.')
})

test('8.2: a failed turn`s subtitle names its first failure (the pill says FAILED), never the count its stats row gives', () => {
  const log = endTurn(turn([bash('bun test tests/width.test.ts', RED)]), 0, false, 9_000)
  const first = log.steps[0]

  expect(log.last?.state).toBe('failed')
  expect(log.last?.story).toBe(`${first?.kind} ${first?.subject}`)
})

// Seen live (the path-guard session): a test run with the wrong runner, then a mutation check in a scratch copy that
// failed as intended, then the project's gate passing; the receipt still said `FAILED · 2 still failing`.
const NOT_LOADED = [
  'bun test v1.4.4',
  '..\\tests\\cockpit\\guard.test.ts:',
  '# Unhandled error between tests',
  "error: Cannot find module 'claude-code/testing' from 'D:\\Projects\\ghostframe-wt\\path-guard\\tests\\cockpit\\guard.test.ts'",
  ' 0 pass',
  ' 1 fail',
  ' 1 error',
  'Ran 1 test across 1 file. [4.00ms]'
].join('\n')

test('13.1: a passing gate (`mise run ci:run -- check`) fixes an earlier red run of any test runner: a mutation check reverted is not left failing', () => {
  const log = endTurn(
    turn([
      bash('cd /c/scratch/guardrun && claude plugin test . 2>&1 | tail -15', ok(' 78 pass\n 0 fail\nRan 78 tests across 7 files.')),
      bash(
        'cd /c/scratch/guardrun; sed -i s/a/b/ hooks/cockpit/guard.ts; claude plugin test . 2>&1 | grep -E "^\\(fail\\)|pass$|fail$"',
        ok('(fail) a link out\n 75 pass\n 3 fail')
      ),
      bash('mise run ci:run -- check 2>&1 | tail -3', ok('ci:run: every step passed.'))
    ]),
    0,
    false,
    9_000
  )

  expect(failureCounts(log.steps).open).toEqual([])
  expect(log.last?.state).toBe('done')
})

test('13.1: a later run of the same test target fixes it, whatever its pipe, its `cd` or a `.` for the folder', () => {
  const cases: [string, string][] = [
    ['claude plugin test . 2>&1 | grep -E "pass|fail"', 'claude plugin test'],
    ['cd D:/Projects/ghostframe && claude plugin test tests/cockpit/guard.test.ts | tail -5', 'claude plugin test tests/cockpit/guard.test.ts'],
    ['bun test tests/a.test.ts 2>&1 | grep -E "pass|fail"', 'cd D:/Projects/ghostframe && bun test tests/a.test.ts 2>&1 | tail -3']
  ]

  for (const [red, green] of cases) {
    const log = endTurn(turn([bash(red, ok(' 12 pass\n 2 fail')), bash(green, ok(' 14 pass\n 0 fail'))]), 0, false, 9_000)

    expect([red, failureCounts(log.steps).open]).toEqual([red, []])
    expect(log.last?.state).toBe('done')
  }
})

test('13.1: a test run that fails before any test runs (the wrong runner for the file) is a failed step, not a red check', () => {
  for (const run of [
    bash('cd tools && bun test ../tests/cockpit/guard.test.ts 2>&1 | tail -15', ok(NOT_LOADED)),
    bash('bun test tests/cockpit/guard.test.ts', exit(1, NOT_LOADED))
  ]) {
    const log = endTurn(turn([run]), 0, false, 9_000)
    const counts = failureCounts(log.steps)

    expect(log.steps[0]?.mark).toBe('✕')
    expect(counts.open).toEqual([])
    expect(counts.stray).toHaveLength(1)
    expect(log.last?.state).toBe('done')
  }
})

test('13.1: the gate leaves the wrong-runner run a failed step, and fixes the mutation check: DONE with 1 failed step', () => {
  const log = endTurn(
    turn([
      bash('cd tools && bun test ../tests/cockpit/guard.test.ts 2>&1 | tail -15', ok(NOT_LOADED)),
      bash('cd /c/scratch/guardrun && claude plugin test . 2>&1 | grep -E "pass$|fail$"', ok(' 75 pass\n 3 fail')),
      bash('mise run ci:run -- check 2>&1 | tail -3', ok('ci:run: every step passed.'))
    ]),
    0,
    false,
    9_000
  )
  const counts = failureCounts(log.steps)

  expect(counts.open).toEqual([])
  expect(counts.stray).toHaveLength(1)
  expect(log.last?.state).toBe('done')
})

test('13.1: a gate fixes checks only when it passes, and a lint passing fixes no test', () => {
  const red = bash('bun test tests/a.test.ts', RED)
  const failedGate = endTurn(turn([red, bash('mise run check', exit(1, 'check failed'))]), 0, false, 9_000)
  const lint = endTurn(turn([red, bash('bunx oxlint', ok(''))]), 0, false, 9_000)

  expect(failedGate.last?.state).toBe('failed')
  expect(lint.last?.state).toBe('failed')
})

// This session's own turn (the review of #120 to #130), replayed: a gate run inside a chain whose first statement
// formats the code, its result read from the summary it greps out of its log. The chain itself always exits 0.
const GATE_CHAIN =
  'PATH="$PWD/tools/node_modules/.bin:$PATH" oxfmt hooks tests 2>&1 | tail -1; timeout 900 mise run check > gate.log 2>&1; echo exit $?; grep -E "pass$|fail$" gate.log'

test('13.1: a gate inside a chain counts by the summary it prints: 0 failing fixes the earlier red runs, any failing fixes none', () => {
  const red = bash('cd runs/tl4 && claude plugin test > tl4.log 2>&1; grep -E "pass$|fail$" tl4.log', ok(' 155 pass\n 1 fail'))
  const passed = endTurn(turn([red, bash(GATE_CHAIN, ok('Finished in 11ms on 320 files\nexit 0\n 974 pass\n 0 fail\n 83 pass\n 0 fail'))]), 0, false, 9_000)
  const failed = endTurn(turn([red, bash(GATE_CHAIN, ok('Finished in 11ms on 320 files\nexit 1\n 973 pass\n 1 fail'))]), 0, false, 9_000)
  const unread = endTurn(turn([red, bash(GATE_CHAIN, ok('Finished in 11ms on 320 files\nexit 0'))]), 0, false, 9_000)

  expect(passed.last?.state).toBe('done')
  expect(failed.last?.state).toBe('failed')
  // No summary, no verdict: `echo exit $?` makes the chain pass whatever the gate did.
  expect(unread.last?.state).toBe('failed')
})

test('13.1: a gate is a task runner`s check or test script, never a test runner given a file', () => {
  for (const c of ['mise run check', 'mise run ci:run -- check', 'bun run --cwd tools check', 'npm run test:unit', 'npm test', 'timeout 900 mise run check'])
    expect([c, isGateCommand(c)]).toEqual([c, true])
  for (const c of ['bun test hooks/b.test.ts', 'timeout 600 bun test hooks/b.test.ts', 'npm test -- hooks/a.test.ts', 'mise run build', 'bun run lint'])
    expect([c, isGateCommand(c)]).toEqual([c, false])
})

// The gate flag `settleStep` records (cd4f380) against what `isGate` worked out for every pair of steps before it, a
// parse of the step's command each time (afd4c92): the same steps are gates, so the same failures are fixed.
test('13.1: the gate flag recorded at settle is the old per-pair parse, step by step', () => {
  const PASS = ok(' 974 pass\n 0 fail')
  const cases: Call[] = [
    bash('mise run check', ok('')),
    bash('mise run ci:run -- check 2>&1 | tail -3', ok('ci:run: every step passed.')),
    bash('bun run --cwd tools check', ok('')),
    bash('npm test', ok('')),
    bash('mise run check', exit(1, 'check failed')),
    bash('bun test', PASS),
    bash('claude plugin test .', PASS),
    bash('bun test hooks/a.test.ts', PASS),
    bash('mise run build', ok('')),
    bash('bun run lint', ok('')),
    bash('echo hi', ok('hi')),
    bash(GATE_CHAIN, ok('exit 0\n 974 pass\n 0 fail')),
    bash(GATE_CHAIN, ok('exit 1\n 973 pass\n 1 fail')),
    bash(GATE_CHAIN, ok('exit 0'))
  ]
  // The old predicate, as afd4c92's isGate read it, for a step that succeeded.
  const oldGate = (kind: string, subject: string, key: string, c: Call): boolean => {
    const said = typeof c.outcome['text'] === 'string' ? c.outcome['text'] : ''
    const output = `${said}\n${(c.outcome['result'] as { stdout?: string } | undefined)?.stdout ?? ''}`

    return passesGate(String(c.input['command']), output) || (kind === 'shell' && isGateCommand(subject)) || (kind === 'test' && keyOf(key).target === '')
  }

  for (const c of cases) {
    const step = turn([c]).steps[0]

    expect([c.input['command'], step?.gate === true]).toEqual([
      c.input['command'],
      step !== undefined && step.mark !== '✕' && oldGate(step.kind, step.subject, step.key, c)
    ])
  }
})

test('13.1: a gate run in the background is no gate at launch: its call returned before it ran', () => {
  const background = { result: { stdout: '', stderr: '', backgroundTaskId: 'bxk1' }, text: 'Command running in background with ID: bxk1' }
  const red = bash('claude plugin test . | grep -E "pass$|fail$"', ok(' 155 pass\n 1 fail'))
  const log = endTurn(turn([red, { tool: 'Bash', input: { command: 'mise run check', run_in_background: true }, outcome: background }]), 0, false, 9_000)

  expect(log.steps[1]?.gate).toBeUndefined()
  expect(log.last?.state).toBe('failed')
})
