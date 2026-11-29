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
  const ok = endBackground(endTurn(launched(), 0, false, 3_000), 'b1', 0, 8_000)
  expect(ok.steps[0]).toMatchObject({ isRunning: false, result: 'exit 0 · 8s', mark: '' })

  const red = endBackground(endTurn(launched(), 0, false, 3_000), 'b1', 1, 8_000)
  expect(red.steps[0]).toMatchObject({ isRunning: false, result: 'exit 1 · 8s', mark: '✕' })
  expect(failureCounts(red.steps).failed).toHaveLength(1)
})

test('a notice for a command of the turn before settles it there; one for no step changes nothing', () => {
  const before = endTurn(launched(), 0, false, 3_000)
  const next = newTurn(before, 't2', 10_000)

  expect(endBackground(next, 'b1', 0, 8_000).prev?.steps[0]).toMatchObject({ isRunning: false, result: 'exit 0 · 8s' })
  expect(endBackground(next, 'nope', 0, 8_000)).toBe(next)
})
