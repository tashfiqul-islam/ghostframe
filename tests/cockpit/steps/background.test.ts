import { expect, test } from 'claude-code/testing'

import { endBackground, endTurn, failureCounts, newLog, newTurn, settleStep, startStep } from '../../../hooks/cockpit/steps/log'
import { groupsOf } from '../../../hooks/cockpit/rows/groups'
import type { StepLog } from '../../../types'

// A command run in the background (its call's `run_in_background`, or ctrl+b mid-run): its call returns at once with
// a `backgroundTaskId`, and the engine's notice says how it ended, `<tool-use-id>` naming the call. Its step reads
// `in background` until that notice settles it, `exit 0 · 8s` (probe of 2026-11-29, approved).
const PROJECT = 'D:\\Projects\\ghostframe'
const LAUNCHED = { result: { stdout: '', stderr: '', backgroundTaskId: 'bxk1' }, text: 'Command running in background with ID: bxk1' }

function launched(): StepLog {
  let log = newTurn(newLog(null, null), 't1', 0)
  log = startStep(log, { id: 'b1', tool: 'Bash', input: { command: 'bun -e "await Bun.sleep(8000)"', run_in_background: true }, at: 1_000 }, PROJECT)

  return settleStep(log, {
    id: 'b1',
    tool: 'Bash',
    input: { command: 'bun -e "await Bun.sleep(8000)"', run_in_background: true },
    outcome: LAUNCHED,
    at: 1_200
  })
}

test('a background command`s step reads in background, still running, and the turn`s end leaves it so', () => {
  const log = launched()

  expect(log.steps[0]).toMatchObject({ isRunning: true, result: 'in background', mark: '' })
  const ended = endTurn(log, 0, false, 3_000)
  expect(ended.steps[0]).toMatchObject({ isRunning: true, result: 'in background' })
  expect(ended.last?.state).toBe('done')
  // The pane: its group says so, not `running`.
  expect(groupsOf([{ step: ended.steps[0]!, start: 1_000, end: undefined }], [], 3_000)[0]?.result).toBe('in background')
})

test('its notice settles it: exit 0 and how long it ran; exit 1 is a failed step, its key the command`s', () => {
  const ok = endBackground(endTurn(launched(), 0, false, 3_000), 'b1', 0, 8_000, 9_000)
  expect(ok.steps[0]).toMatchObject({ isRunning: false, result: 'exit 0 · 8s', mark: '', ranMs: 8_000 })

  const red = endBackground(endTurn(launched(), 0, false, 3_000), 'b1', 1, 8_000, 9_000)
  expect(red.steps[0]).toMatchObject({ isRunning: false, result: 'exit 1 · 8s', mark: '✕' })
  expect(failureCounts(red.steps).failed).toHaveLength(1)
})

test('a notice for a command of the turn before settles it there; one for no step changes nothing', () => {
  const before = endTurn(launched(), 0, false, 3_000)
  const next = newTurn(before, 't2', 10_000)

  expect(endBackground(next, 'b1', 0, 8_000, 9_000).prev?.steps[0]).toMatchObject({ isRunning: false, result: 'exit 0 · 8s' })
  expect(endBackground(next, 'nope', 0, 8_000, 9_000)).toBe(next)
})

test('a notice that gives no duration (as Claude Code`s often does not): its time runs from the command`s start to the notice', () => {
  // The command started at 1 s into a turn that started at 0; its notice comes at 16 s.
  const ended = endBackground(endTurn(launched(), 0, false, 3_000), 'b1', 0, undefined, 16_000)

  expect(ended.steps[0]).toMatchObject({ isRunning: false, result: 'exit 0 · 15s' })
})

test('13.1: a gate run in the background gets its gate flag when its notice says it passed, and then fixes earlier failures', () => {
  const background = { result: { stdout: '', stderr: '', backgroundTaskId: 'bxk2' }, text: 'Command running in background with ID: bxk2' }
  let log = newTurn(newLog(null, null), 't1', 0)
  log = startStep(log, { id: 'r1', tool: 'Bash', input: { command: 'bun test hooks/a.test.ts' }, at: 1_000 }, PROJECT)
  log = settleStep(log, {
    id: 'r1',
    tool: 'Bash',
    input: { command: 'bun test hooks/a.test.ts' },
    outcome: { isError: true, text: 'Exit code 1\n 12 pass\n 2 fail' },
    at: 1_500
  })
  log = startStep(log, { id: 'g1', tool: 'Bash', input: { command: 'mise run check', run_in_background: true }, at: 2_000 }, PROJECT)
  log = settleStep(log, { id: 'g1', tool: 'Bash', input: { command: 'mise run check', run_in_background: true }, outcome: background, at: 2_100 })
  const ended = endTurn(log, 0, false, 3_000)

  // At launch it is no gate: the red run is still failing.
  expect(ended.steps[1]?.gate).toBeUndefined()
  expect(failureCounts(ended.steps).open).toHaveLength(1)

  const passed = endBackground(ended, 'g1', 0, 60_000, 62_000)
  expect(passed.steps[1]?.gate).toBe(true)
  expect(failureCounts(passed.steps).open).toEqual([])

  // A gate that fails is no gate, and a failed check of its own: the red run stays open beside it.
  const failed = endBackground(ended, 'g1', 1, 60_000, 62_000)
  expect(failed.steps[1]?.gate).toBeUndefined()
  expect(failureCounts(failed.steps).open).toEqual(['bun · test · hooks/a.test.ts', 'mise · ·'])
})

test('8.2, 13.1: a failure a command fixes after its turn ended leaves the turn`s summary: it names only failures still standing (#120)', () => {
  const command = 'git check-ignore -q tmp.log'
  let log = newTurn(newLog(null, null), 't1', 0)
  log = startStep(log, { id: 'f1', tool: 'Bash', input: { command }, at: 1_000 }, PROJECT)
  log = settleStep(log, { id: 'f1', tool: 'Bash', input: { command }, outcome: { isError: true, text: 'Exit code 1' }, at: 1_500 })
  // The same command again, in the background: its notice comes after the turn's end.
  log = startStep(log, { id: 'b2', tool: 'Bash', input: { command, run_in_background: true }, at: 2_000 }, PROJECT)
  log = settleStep(log, { id: 'b2', tool: 'Bash', input: { command, run_in_background: true }, outcome: LAUNCHED, at: 2_100 })
  const ended = endTurn(log, 0, false, 3_000)

  expect(failureCounts(ended.steps)).toMatchObject({ open: [], stray: [ended.steps[0]?.key] })
  expect(ended.last?.story).toBe('shell git check-ignore -q tmp.log failed')

  const fixed = endBackground(ended, 'b2', 0, 1_000, 5_000)

  expect(failureCounts(fixed.steps)).toMatchObject({ open: [], stray: [] })
  expect(fixed.last).toMatchObject({ state: 'done', story: 'shell git check-ignore -q tmp.log' })
})
