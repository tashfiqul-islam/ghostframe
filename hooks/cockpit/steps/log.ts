// Cockpit's step log: one turn's tool calls as steps (spec E.12, E.37, E.39, H.5; amendments 1 and 2; spec 13).
// Pure: hooks/cockpit/log.ts keeps the log in $.state and hooks/cockpit/rows/ draws it.
import { commandAfter, duration, typedAfter } from '../../shared/look/format'
import type { LastTurn, Receipt, StepLog, LogStep } from '../../../types'
import { DENIED } from '../../shared/calls/describe'
import { levelsOf } from '../../shared/look/trace'
import { exitOf } from '../../shared/look/words'
import { parseTests } from '../../shared/calls/tests'
import { shellText } from '../../shared/calls/ships'
import { canFail, failureKey, fixes, hookWords, isCheckCommand, isGateCommand, keyOf, keyText, negativeAnswer, passesGate } from './failures'
import { UNLISTED, command, kindOf, rec, subjectOf } from './kinds'
import { NOT_LOADED, outcomeOf } from './results'

/** A call as it starts: its id, tool, input, and the wall clock in ms. */
export type StepStart = { id: string; tool: string; input: unknown; at: number }

/** What the call came back with, as `tool.call`'s `next(e)` resolves (a deny, an error, or the tool's record). */
export type Outcome = {
  result?: unknown
  text?: string | undefined
  isError?: true | undefined
  deny?: string | undefined
  /** The commit a `git commit` step made, when Cockpit read it from Git (its output had no `[branch sha]` line). */
  commit?: { sha: string; subject: string } | undefined
  /**
   * The person's Esc cut the call (its `tool.call` dispatch's signal aborted): `interrupted`, whatever the engine's
   * words, which for a call cut at its dialog are the same as the person's `No` (7.14, 13.8).
   */
  isCut?: true | undefined
}

/** A call as it ends; `blockedBy`, what refused it before it ran (a hook, a rule, the ceiling), when one did (13.7). */
export type StepEnd = StepStart & { outcome: Outcome; blockedBy?: string | undefined; blockedSubject?: string | undefined }

// shortcut: one turn is held whole; past this many steps the oldest are dropped and counted in `dropped`.
// Move the log to $.store when history lands (phase 8).
const STEPS_MAX = 5_000

/** An empty log for a turn that started at `startedAt`; unknown (null), the turn's first step starts its clock. */
export function newLog(turn: string | null, startedAt: number | null): StepLog {
  return {
    turn,
    startedAt,
    segmentStart: startedAt,
    segmentFrom: 0,
    segmentMs: 0,
    workedMs: 0,
    steps: [],
    dropped: 0,
    turnNo: 0,
    isTurnRunning: false,
    said: '',
    mode: null,
    modeSince: null,
    asking: [],
    last: null,
    prev: null
  }
}

/**
 * A main-loop turn starts: the next number, an empty log, and the last turn that had steps kept for
 * `[ STEPS · TURN n ]` until this one has its own.
 * @param files how many files the turn before changed, as its FILES lists them (8.5): its interrupted line's count
 */
export function newTurn(log: StepLog, turn: string, startedAt: number | null, files = 0, isCommand = false): StepLog {
  const prev = log.steps.length > 0 ? { turnNo: log.turnNo, steps: log.steps, dropped: log.dropped } : log.prev
  // The turn before was interrupted (screen 06): it ended aborted, or it never ended before this prompt came.
  const isCut = log.turnNo > 0 && (log.last?.state === 'interrupted' || log.isTurnRunning)
  const cut = isCut ? { cut: { turnNo: log.turnNo, steps: log.steps.length + log.dropped, files, startedAt: log.startedAt } } : {}

  // Agents' pages no receipt has counted yet (a background agent's, between turns) go to this turn's first receipt.
  return {
    ...newLog(turn, startedAt),
    turnNo: isCommand ? commandAfter(log.turnNo) : typedAfter(log.turnNo),
    isTurnRunning: true,
    prev,
    ...cut,
    ...(log.agentWork === undefined ? {} : { agentWork: log.agentWork })
  }
}

/**
 * A main-loop turn no prompt was typed for starts (its agents' reports, say): it carries on the typed turn before
 * it, its number and its steps, with a start, a first step and a time of its own for its receipt. Before any typed
 * turn, it is a turn of its own.
 */
export function continueTurn(log: StepLog, turn: string, at: number): StepLog {
  if (log.turnNo === 0) return newTurn(log, turn, at)

  return {
    ...log,
    turn,
    // A report turn carries the typed turn on: its engine turns are all the typed turn's (#132).
    engineTurns: [...new Set([...engineTurnsOf(log), turn])],
    isTurnRunning: true,
    isResuming: false,
    segmentStart: at,
    segmentFrom: log.steps.length + log.dropped,
    segmentMs: 0,
    said: '',
    mode: null,
    modeSince: null,
    asking: []
  }
}

/**
 * The engine turns of the log's typed turn, oldest first (#132): its own, then the report turns that carried it on.
 * @param log the step log
 * @returns their ids
 */
export const engineTurnsOf = (log: StepLog): string[] => log.engineTurns ?? (log.turn === null ? [] : [log.turn])

/**
 * A notice or an agent's report reached an idle session (8.2): the engine will start an engine turn for it, which
 * carries the typed turn on. From now the turn is live, though that turn has not started. A session with no typed
 * turn yet has nothing to resume. A notice to an idle session that comes while the log still reads running is the end
 * of the engine turn before it, not yet noted (its note waits on the files the turn changed): the flag stays through
 * that end, and the next engine turn's start clears it.
 * @param log the step log
 * @returns the log, resuming
 */
export function noteResuming(log: StepLog): StepLog {
  return log.turnNo > 0 ? { ...log, isResuming: true } : log
}

/**
 * Whether an engine turn's end comes after a newer engine turn of the typed turn has started (8.2): its end waited on
 * the notes of the files it changed, and a notice started the next engine turn in the meantime. The newer turn is the
 * one whose end ends the typed turn.
 * @param log the step log
 * @param turn the engine turn that ended
 * @returns whether a newer engine turn of this typed turn is running
 */
export const isSuperseded = (log: StepLog, turn: string): boolean => log.isTurnRunning && log.turn !== turn && engineTurnsOf(log).includes(turn)

/** Claude said something in this turn: its first sentence is `[ NOW ]`'s row 1. */
export function noteSaid(log: StepLog, text: string): StepLog {
  const line =
    text
      .split('\n')
      .find(l => l.trim().length > 0)
      ?.trim() ?? ''
  const sentence = /^.*?[.!?](?=\s|$)/.exec(line)?.[0] ?? line

  return sentence.length === 0 ? log : { ...log, said: sentence }
}

/** The spinner's mode changed (`thinking`, `requesting`, …): kept with when it began, for `[ NOW ]`'s row 2. */
export function noteMode(log: StepLog, mode: string, at: number): StepLog {
  return log.mode === mode ? log : { ...log, mode, modeSince: at }
}

/** A step waits on the person's permission answer. */
export function askStep(log: StepLog, id: string): StepLog {
  return log.asking.includes(id) ? log : { ...log, asking: [...log.asking, id] }
}

/** A step no longer waits on the person: the mode's decider (auto mode's classifier) answers it instead. */
export function unaskStep(log: StepLog, id: string): StepLog {
  return log.asking.includes(id) ? { ...log, asking: log.asking.filter(x => x !== id) } : log
}

/**
 * Whether a step failed in a way the turn is answerable for (13.1): a test, shell, edit, write or agent step that
 * errored. A failed fetch or search is a source problem (amendment 6), and a blocked or denied step is no failure.
 */
/** A step whose settled mark says it failed (its exit, its answer), whatever the turn makes of it. */
export const isFailedMark = (s: LogStep): boolean => s.mark === '✕'

/** A step that committed or published. */
export const isShipMark = (s: LogStep): boolean => s.mark === '↗' || s.mark === '±'

export const isTurnFailure = (s: LogStep): boolean => s.mark === '✕' && canFail(s.kind) && s.state === undefined

/** Whether a step succeeded, so it can fix a failure: settled, not failed, not blocked, denied or cut. */
const succeeded = (t: LogStep) => !t.isRunning && t.mark !== '✕' && t.state === undefined && t.result !== 'interrupted'

/** How many failure rows the left draws for a turn (13.1); past them, one `+ n more · /steps n` row. */
export const FAILURE_ROWS = 3

/**
 * Whether a failed step draws a failure row in fallback (13.1): it is the first failure of its key, and its key is
 * one of the turn's first three to fail. It depends only on failures that settled before it, so a row drawn stays drawn.
 * @param steps the typed turn's steps
 * @param index the step's place in them
 * @returns whether it draws its row
 */
export function isShownFailure(steps: readonly LogStep[], index: number): boolean {
  const s = steps[index]

  if (s === undefined || !isTurnFailure(s)) return false

  // Earlier means settled earlier, not started earlier: with calls in parallel a step started first can fail after
  // this one drew its row, and must not take its place. A settled step's clock is fixed, so the answer never changes.
  // shortcut: two failures settling in the same millisecond fall back to start order; upgrade if one is ever seen.
  const before = steps.filter((t, k) => k !== index && isTurnFailure(t) && (t.clock < s.clock || (t.clock === s.clock && k < index)))

  return !before.some(t => t.key === s.key) && new Set(before.map(t => t.key)).size < FAILURE_ROWS
}

/**
 * Whether a later step fixes a failure (13.1): it succeeded with the same or a broader key, or, for a failed edit or
 * write, it changed that file (a shell step's `sed -i` or script, by the work tree's diff).
 */
function fixesFailure(t: LogStep, failed: LogStep): boolean {
  const key = keyOf(failed.key)

  return (
    (succeeded(t) && (fixes(keyOf(t.key), key) || (isGate(t) && isCheck(failed)))) ||
    ((key.program === 'edit' || key.program === 'write') && t.changed?.includes(key.target) === true)
  )
}

/**
 * Whether a step ran the project's whole check or test suite and it passed (13.1), as `settleStep` decided once: it
 * fixes every earlier failed check, whatever its runner, its pipe or its folder (a mutation check that failed as
 * intended and was reverted). Read as a flag: `isOpen` asks it of every pair of steps, so nothing here parses.
 */
const isGate = (s: LogStep): boolean => s.gate === true

/** Whether a failed step is still open (13.1): a turn failure no later step of the turn fixed. */
export function isOpen(steps: readonly LogStep[], index: number): boolean {
  const s = steps[index]

  return s !== undefined && isTurnFailure(s) && !steps.slice(index + 1).some(t => fixesFailure(t, s))
}

/**
 * The files a step changed are noted on it, once the work tree's diff after it has been read (13.1).
 * @param log the step log
 * @param id the step's call id
 * @param paths the files, as [ FILES ] shows them
 * @returns the log
 */
export function noteChanged(log: StepLog, id: string, paths: readonly string[]): StepLog {
  const at = log.steps.findIndex(s => s.id === id)
  const s = log.steps[at]

  return s === undefined ? log : restated({ ...log, steps: log.steps.with(at, { ...s, changed: [...paths] }) })
}

/**
 * Whether a step rules on the turn's work (13.1): a test, or a shell check (a build, a lint, a type check). Still
 * failing at the turn's end, it makes the turn FAILED; any other failure left open is a failed step.
 */
export const isCheck = (s: LogStep): boolean => (s.kind === 'test' && s.result !== NOT_LOADED) || (s.kind === 'shell' && isCheckCommand(s.subject))

/** A launch one of whose agents failed (13.1): FAILED, and never fixed but by the same agent. */
const isAgentFailure = (s: LogStep): boolean => s.kind === 'agent' && !s.isRunning && s.state === undefined && (s.failed ?? 0) > 0

/**
 * The failures of these steps counted by key (13.1): the same failing command run five times is one failure. `open`
 * holds the keys still failing that make the turn FAILED (checks and agents); `stray`, the other keys left unfixed,
 * the turn's failed steps.
 */
export function failureCounts(steps: readonly LogStep[], from = 0): { failed: string[]; open: string[]; stray: string[] } {
  const failed = new Set<string>()
  const open = new Set<string>()
  const stray = new Set<string>()

  for (const [i, s] of steps.entries()) {
    if (i < from) continue
    if (isAgentFailure(s)) {
      failed.add(s.key)
      open.add(s.key)
    }
    if (!isTurnFailure(s)) continue

    failed.add(s.key)
    if (isOpen(steps, i)) (isCheck(s) ? open : stray).add(s.key)
  }

  // A key left open by a check run and by another step is still failing, not a failed step.
  return { failed: [...failed], open: [...open], stray: [...stray].filter(k => !open.has(k)) }
}

/** How a refused call is told apart (13.7, 13.8): the person's refusal is a denial; any other refusal is a block. */
function refusal(end: StepEnd): { state: 'blocked' | 'denied'; why: string } | undefined {
  const said = end.outcome.deny ?? end.outcome.text ?? ''

  if (end.outcome.isCut === true) return undefined
  if (end.blockedBy !== undefined) return { state: 'blocked', why: end.blockedBy }

  // A hook's refusal the check did not name: its script and message from the engine's words (13.7).
  const hook = hookWords(said)

  if (hook !== undefined) return { state: 'blocked', why: `by a hook · ${hook.script}${hook.message.length > 0 ? ` · ${hook.message}` : ''}` }
  if (DENIED.test(said)) return { state: 'denied', why: '' }
  if (end.outcome.deny === undefined) return undefined

  const by = /classifier|auto[- ]mode/i.test(said) ? 'by the classifier' : /sandbox/i.test(said) ? 'by the sandbox' : 'by a policy'
  const reason =
    said
      .split('\n')
      .find(l => l.trim().length > 0)
      ?.trim() ?? ''

  return { state: 'blocked', why: reason.length > 0 ? `${by} · ${reason}` : by }
}

const clockOf = (log: StepLog, at: number) => Math.max(0, at - (log.startedAt ?? at))

/**
 * A call starts: its row appears last, in progress. An agent call joins the launch still running
 * in this turn, so a parallel launch is one row (amendment 1).
 */
export function startStep(started: StepLog, call: StepStart, cwd?: string): StepLog {
  if (UNLISTED.has(call.tool)) return started

  const log = started.startedAt === null ? { ...started, startedAt: call.at, segmentStart: started.segmentStart ?? call.at } : started
  const kind = kindOf(call.tool, call.input)

  if (kind === 'agent') {
    const at = log.steps.findLastIndex(s => s.kind === 'agent' && s.isRunning)
    const launch = log.steps[at]

    if (launch !== undefined) {
      const calls = [...(launch.calls ?? []), call.id]
      const joined: LogStep = { ...launch, calls, subject: `${calls.length} launched` }

      return { ...log, steps: log.steps.with(at, joined) }
    }

    const row: LogStep = {
      id: call.id,
      kind,
      subject: '1 launched',
      key: `agent:${call.id}`,
      result: '',
      mark: '',
      isRunning: true,
      clock: clockOf(log, call.at),
      calls: [call.id],
      done: 0,
      failed: 0
    }

    return push(log, row)
  }

  const subject = subjectOf(call.tool, call.input, cwd)
  const file = rec(call.input)['file_path'] ?? rec(call.input)['notebook_path']
  const row: LogStep = {
    id: call.id,
    kind,
    subject,
    key: keyText(failureKey(kind, command(call.input), typeof file === 'string' ? file : '', cwd, call.tool === 'PowerShell' ? 'pwsh' : 'bash')),
    result: '',
    mark: '',
    isRunning: true,
    clock: clockOf(log, call.at)
  }

  return push(log, row)
}

function push(log: StepLog, row: LogStep): StepLog {
  const steps = [...log.steps, row]
  const over = Math.max(0, steps.length - STEPS_MAX)

  return { ...log, steps: steps.slice(over), dropped: log.dropped + over }
}

/** A call ends: its row settles, once. A launch settles when its last agent returns. */
export function settleStep(log: StepLog, end: StepEnd): StepLog {
  const at = log.steps.findIndex(s => s.isRunning && (s.id === end.id || s.calls?.includes(end.id) === true))
  const row = log.steps[at]

  if (row === undefined) return log

  const clock = clockOf(log, end.at)

  if (row.kind === 'agent') {
    const isFailed = end.outcome.isError === true || end.outcome.deny !== undefined

    // A background agent's call returns as it launches: its report ends it (`endLaunched`).
    return !isFailed && isLaunchedOnly(end.outcome.result) ? log : endLaunched(log, end.id, isFailed, end.at)
  }

  const asking = log.asking.filter(id => id !== end.id)
  const settled = (step: LogStep): StepLog => ({ ...log, asking, mode: 'requesting', modeSince: end.at, steps: log.steps.with(at, step) })
  const refused = refusal(end)

  // Run in the background (its call's `run_in_background`, or ctrl+b mid-run): the call returned as it went there, with
  // a task id; the step runs on until the engine's notice ends it (`endBackground`).
  const isShell = end.tool === 'Bash' || end.tool === 'PowerShell'

  if (refused === undefined && isShell && end.outcome.isError !== true && typeof rec(end.outcome.result)['backgroundTaskId'] === 'string')
    return settled({ ...row, result: 'in background', mark: '', isRunning: true, background: log.startedAt === null ? end.at : log.startedAt + row.clock })

  // Refused before it ran: blocked by a system (13.7) or denied by the person (13.8); neither is a failure.
  if (refused !== undefined)
    return settled({
      ...row,
      subject: end.blockedSubject ?? row.subject,
      result: refused.state,
      mark: '',
      isRunning: false,
      clock,
      state: refused.state,
      why: refused.why
    })

  const said = end.outcome.text ?? ''
  const stderr = rec(end.outcome.result)['stderr']
  // A test with its runner's summary in the output is decided by that summary, whatever the pipeline exited (13.1).
  const summary = row.kind === 'test' ? parseTests(said) : undefined
  const shell = end.tool === 'PowerShell' ? 'pwsh' : 'bash'
  const negative =
    end.outcome.isError === true && summary === undefined
      ? negativeAnswer(command(end.input), exitOf(said), typeof stderr === 'string' ? stderr : undefined, shell)
      : undefined

  // A search or a compare that answered "no" (13.1): a passing step.
  if (negative !== undefined) return settled({ ...row, result: negative, mark: '', isRunning: false, clock })

  const isFix = log.steps.some((s, i) => i < at && isOpen(log.steps, i) && fixes(keyOf(row.key), keyOf(s.key)))
  const { result, mark } = outcomeOf(row.kind, end.tool, end.input, end.outcome, isFix)

  // The step is answered; the model is called again: `[ NOW ]` says `waiting` from here.
  // A gate that passed (13.1), decided once here: a task runner's check or test script, a test run with no target
  // (`bun test`, `claude plugin test .`), or a gate anywhere in a chain whose summary says it passed.
  const isShellTool = end.tool === 'Bash' || end.tool === 'PowerShell'
  // A command sent to the background returned before it ran: it is no gate now (its notice says how it ended).
  const isBackgrounded = typeof rec(end.outcome.result)['backgroundTaskId'] === 'string'
  const isGatePass =
    mark !== '✕' &&
    !isBackgrounded &&
    ((row.kind === 'shell' && isGateCommand(row.subject)) ||
      (row.kind === 'test' && keyOf(row.key).target === '') ||
      (isShellTool && passesGate(command(end.input), `${said}\n${shellText(end.outcome.result)}`)))

  return settled({
    ...row,
    result,
    mark,
    isRunning: false,
    clock,
    ...(end.outcome.commit === undefined ? {} : { commit: end.outcome.commit }),
    ...(isGatePass ? { gate: true as const } : {})
  })
}

/** Whether an Agent call's record says it only launched its agent, which runs on in the background. */
export function isLaunchedOnly(result: unknown): boolean {
  const status = typeof result === 'object' && result !== null && 'status' in result ? result.status : undefined

  return status === 'async_launched' || status === 'remote_launched'
}

/**
 * A launch's row with one more of its agents ended, counted once by its Agent call's id: `6 done · 1 failed` once the
 * last has. `clockAt` undefined: an earlier turn's launch, whose start is no longer known, keeps its row's clock.
 * @param steps the turn's steps
 * @param call the agent's Agent call
 * @param isFailed whether it failed
 * @param clockAt the turn's clock now, for a launch of this turn
 * @returns the steps, or undefined when no launch row holds the call or it was counted already
 */
export function settleLaunch(steps: readonly LogStep[], call: string, isFailed: boolean, clockAt: number | undefined): LogStep[] | undefined {
  const i = steps.findIndex(s => s.kind === 'agent' && s.calls?.includes(call) === true)
  const row = steps[i]

  if (row === undefined || row.ended?.includes(call) === true) return undefined

  const ended = [...(row.ended ?? []), call]
  const done = (row.done ?? 0) + (isFailed ? 0 : 1)
  const failed = (row.failed ?? 0) + (isFailed ? 1 : 0)
  const isRunning = ended.length < (row.calls?.length ?? 1)
  const result = isRunning ? '' : [`${done} done`, ...(failed > 0 ? [`${failed} failed`] : [])].join(' · ')

  return steps.with(i, { ...row, ended, done, failed, isRunning, result, mark: '', clock: isRunning || clockAt === undefined ? row.clock : clockAt })
}

/**
 * One agent of a launch ended (amendment 1): the launch counts it once, by its Agent call's id, whether its report
 * or its call's return said so first; the row settles, `6 done · 1 failed`, when the last of its agents has ended.
 * A launch of an earlier turn (its agents ran in the background) settles in that turn's steps.
 */
export function endLaunched(log: StepLog, call: string, isFailed: boolean, at: number): StepLog {
  const settle = (steps: readonly LogStep[], clockAt: number | undefined) => settleLaunch(steps, call, isFailed, clockAt)
  const own = settle(log.steps, clockOf(log, at))

  if (own !== undefined) return restated({ ...log, steps: own })

  const prev = log.prev === null ? undefined : settle(log.prev.steps, undefined)

  return prev === undefined || log.prev === null ? log : { ...log, prev: { ...log.prev, steps: prev } }
}

/**
 * A command run in the background ended, as the engine's notice says (its `<tool-use-id>` names the call): its step
 * settles where it is, this turn's or the turn before's, `exit 0 · 8s`; a nonzero exit is a failure of its key, and a
 * command the engine stopped with no exit code reads `stopped`.
 * A gate that exits 0 gets its gate flag here (13.1), as `settleStep` gives one that ran in the foreground.
 * @param log the step log
 * @param call the command's tool_use_id
 * @param exit its exit code, or null when the notice gives none
 * @param ms how long it ran, from the notice; undefined when it says none (Claude Code's often does not)
 * @param at the wall clock as the notice came, for its time when the notice gives none
 * @returns the log, the same one when no step of it runs
 */
export function endBackground(log: StepLog, call: string, exit: number | null, ms: number | undefined, at: number): StepLog {
  const settle = (steps: readonly LogStep[]): LogStep[] | undefined => {
    const i = steps.findIndex(s => s.id === call && s.background !== undefined && s.isRunning)
    const row = steps[i]

    if (row === undefined || row.background === undefined) return undefined

    const took = ms ?? Math.max(0, at - row.background)
    const result = `${exit === null ? 'stopped' : `exit ${exit}`} · ${duration(took)}`
    const isGatePass = exit === 0 && ((row.kind === 'shell' && isGateCommand(row.subject)) || (row.kind === 'test' && keyOf(row.key).target === ''))

    return steps.with(i, { ...row, isRunning: false, result, mark: exit === 0 ? '' : '✕', ranMs: took, ...(isGatePass ? { gate: true as const } : {}) })
  }
  const own = settle(log.steps)

  if (own !== undefined) return restated({ ...log, steps: own })

  const prev = log.prev === null ? undefined : settle(log.prev.steps)

  return prev === undefined || log.prev === null ? log : { ...log, prev: { ...log.prev, steps: prev } }
}

/** `[ LAST ]`'s verdict: the state word, the story in a few words, and what waits. */
function verdict(steps: readonly LogStep[], isAborted: boolean, isError = false, said = ''): Pick<LastTurn, 'state' | 'story' | 'wait'> {
  // The story never repeats a count the head card's stats give (8.2): the reply's first sentence, else the last step.
  const last = steps.at(-1)
  const told = said.length > 0 ? said : last === undefined ? 'no steps' : `${last.kind} ${last.subject}`

  if (isAborted) {
    const cutAt = steps.findLast(s => s.result === 'interrupted')

    return { state: 'interrupted', story: cutAt === undefined ? told : `cut at ${cutAt.kind} ${cutAt.subject}`, wait: '' }
  }

  if (isError) return { state: 'failed', story: 'ended in an error', wait: 'ask Claude to continue' }
  if (steps.length === 0) return { state: 'done', story: told, wait: '' }

  // Counted by key (13.1): a failing command run five times is one failure.
  const counts = failureCounts(steps)
  const first = steps.find((s, i) => isOpen(steps, i) && s.key === counts.open[0])

  if (first !== undefined) {
    return { state: 'failed', story: `${first.kind} ${first.subject}`, wait: 'ask Claude to continue' }
  }

  const shipped = steps.findLast(s => s.mark === '↗')
  const committed = steps.findLast(s => s.mark === '±')
  // The head card's stats already count the failed steps (8.2): the story names the first one instead.
  const firstStray = steps.find((s, i) => isOpen(steps, i) && counts.stray.includes(s.key))
  const facts = [
    ...(firstStray === undefined ? [] : [`${firstStray.kind} ${firstStray.subject} failed`]),
    ...(committed === undefined ? [] : [`↗ ${committed.result}`]),
    ...(shipped === undefined ? [] : [`↗ ${shipped.result}`])
  ]

  return { state: 'done', story: facts.length > 0 ? facts.join(' · ') : told, wait: '' }
}

/**
 * An ended turn's verdict again from its steps as they are now (8.2): a step that settles after the turn ended (a
 * background command's notice, a late agent, the files a step changed) can fix a failure the summary names, and the
 * stats row, read from the steps, would say so while the summary did not. A running turn has no verdict yet; an
 * interrupted one is that, whatever its steps say.
 * @param log the step log
 * @returns the log with its `last` made from the steps now
 */
function restated(log: StepLog): StepLog {
  if (log.isTurnRunning || log.last === null || log.last.state === 'interrupted') return log

  const isError = log.last.isError === true

  return { ...log, last: { ...log.last, ...verdict(log.steps, false, isError, log.said) } }
}

/**
 * An engine turn ended: a step still running was cut (an interrupted turn has no receipt; correction G), its clock
 * the turn's end, or where it started when the turn's start is unknown. The head turns to `[ LAST ]`. One clock:
 * `endedAt` (Cockpit's) makes the engine turn's time `endedAt − segmentStart`, the one value its receipt and the
 * live row read; `[ LAST ]` adds the typed turn's earlier engine turns (`workedMs`). Without `endedAt`, or without
 * a known start, the engine's `engineMs` stands.
 */
export function endTurn(log: StepLog, engineMs: number, isAborted = false, endedAt?: number, isError = false, turn?: string): StepLog {
  // The end of an engine turn the typed turn has already left behind ends nothing (8.2).
  if (turn !== undefined && isSuperseded(log, turn)) return log

  const segmentMs = endedAt !== undefined && log.segmentStart !== null ? Math.max(0, endedAt - log.segmentStart) : engineMs
  const turnEnd = log.startedAt === null ? undefined : endedAt !== undefined ? Math.max(0, endedAt - log.startedAt) : log.workedMs + segmentMs
  // A launch still running when the turn ends ran its agents in the background: it settles when they report.
  // A command in the background runs on past the turn too, interrupted or not: its notice ends it.
  const isCut = (s: LogStep) => s.isRunning && s.background === undefined && (isAborted || s.kind !== 'agent')
  const steps = log.steps.map(s => (isCut(s) ? { ...s, isRunning: false, result: 'interrupted', mark: '' as const, clock: turnEnd ?? s.clock } : s))
  const workedMs = log.workedMs + segmentMs
  // One clock (13.9): the typed turn's time, its prompt to this end, for its one receipt, the pane head and `/steps`
  // alike; an agent's report turn carries the typed turn on, so its end is the typed turn's end so far.
  const last: LastTurn = {
    ...verdict(steps, isAborted, isError && !isAborted, log.said),
    ...(isError && !isAborted ? { isError: true as const } : {}),
    durationMs: turnEnd ?? segmentMs,
    endedAt: log.segmentStart === null ? null : log.segmentStart + segmentMs
  }

  return { ...log, steps, segmentMs, workedMs, isTurnRunning: false, asking: [], mode: null, modeSince: null, last }
}

/** A page as a receipt counts it: the fetch's host and path, as `[ SOURCES ]` keeps one row per page. */
const pageOf = (subject: string) => subject.toLowerCase().replace(/^www\./, '')

/**
 * An agent's own call ended (B3): a page it fetched joins what the next receipt counts, by the same subject a
 * main-loop step of it would have. Its step counts nothing; the files it changed are FILES' (8.5).
 */
export function noteAgentWork(log: StepLog, tool: string, input: unknown, cwd?: string): StepLog {
  if (kindOf(tool, input) !== 'fetch') return log

  const had = log.agentWork?.pages ?? []

  return { ...log, agentWork: { pages: [...new Set([...had, pageOf(subjectOf(tool, input, cwd))])] } }
}

/** A receipt was written: the agents' pages it counted clear; what came after it waits for the next receipt. */
export function clearAgentWork(log: StepLog, counted: StepLog['agentWork']): StepLog {
  const had = log.agentWork

  if (had === undefined || counted === undefined) return log

  const pages = had.pages.filter(p => !counted.pages.includes(p))
  const { agentWork: _, ...rest } = log

  return pages.length === 0 ? rest : { ...rest, agentWork: { pages } }
}

/**
 * A typed turn's one receipt (7.12): written when its last engine turn ends with no agent running, it counts the
 * whole turn from its header: every step (the report turns' too), the agents its launches started, failures and how
 * many were fixed, files changed, the last commit, the failures left open, and the turn's time.
 * @param files how many files the turn changed: the count FILES lists (8.5), the one the pane head shows
 */
export function receiptOf(log: StepLog, files: number): Receipt {
  const from = 0
  const all = log.steps
  const counts = failureCounts(all, from)
  // One open row per key (13.1), its latest attempt's.
  const open = counts.open.flatMap(key => {
    const s = all.findLast((t, i) => i >= from && t.key === key && (isTurnFailure(t) || isAgentFailure(t)))

    return s === undefined ? [] : [{ kind: s.kind, subject: s.subject, result: s.result, clock: s.clock }]
  })
  const steps = all.slice(from)
  // Agents' pages count too, once each beside the main loop's (B3); their steps do not.
  const pages = new Set([...steps.filter(s => s.kind === 'fetch').map(s => pageOf(s.subject)), ...(log.agentWork?.pages ?? [])])
  const launched = steps.filter(s => s.kind === 'agent').reduce((n, s) => n + (s.calls?.length ?? 1), 0)
  const kinds: Record<string, number> = {}

  for (const s of steps) kinds[s.kind] = (kinds[s.kind] ?? 0) + 1

  // One clock (13.9): the typed turn's own time, its header to its end, the time the pane head shows.
  const durationMs = log.last?.durationMs ?? log.workedMs
  // The trace (7.12): the steps bucketed over that time, one cell per bucket, 3 to 12 cells.
  const levels = levelsOf(
    steps.map(s => s.clock),
    durationMs,
    Math.max(3, Math.min(12, steps.length))
  )
  const pr = steps.findLast(s => s.mark === '↗' && /^PR #\d+$/.test(s.result))?.result
  const isCut = log.last?.state === 'interrupted'
  const isError = log.last?.isError === true
  const state = isCut ? 'interrupted' : open.length > 0 || isError ? 'failed' : 'done'

  return {
    turn: log.turn,
    turnNo: log.turnNo,
    answer: '',
    state,
    agents: 0,
    steps: all.length + log.dropped,
    failures: counts.failed.length,
    fixed: counts.failed.length - counts.open.length - counts.stray.length,
    stray: counts.stray.length,
    ...(isError ? { isError: true as const } : {}),
    blocked: steps.filter(s => s.state === 'blocked').length,
    files,
    launched,
    sources: pages.size,
    commit: steps.findLast(s => s.mark === '±')?.result ?? '',
    levels,
    kinds,
    shipped: steps.findLast(s => s.mark === '±')?.result ?? pr ?? '',
    open,
    durationMs
  }
}
