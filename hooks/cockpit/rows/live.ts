// The left's live area (spec 7.11, 9.3, screens 02, 04, 31): the live line, or the `NEEDS YOU` row while the turn waits
// on the person, or the `WAITING` row while it waits on the API; in fallback the running steps and the to-do in
// progress as branches under it. Pure: cockpit/left.tsx draws what this returns.
import { waitingOn } from '../agents/roster'
import type { RosterAgent, StepLog, TodoItem } from '../../../types'
import type { Part } from '../../shared/parts'
import { textCells } from '../../shared/look/spine'
import { waitingRow } from './events'
import { branchRow, liveRows } from './left'
import { TOKEN } from '../../shared/look/palette'

/** A pause the engine's spinner names (rate limit, API retry), which the live line says as `WAITING` (7.10). */
const PAUSE = /rate.?limit|overloaded|retry|retrying/i

/**
 * The live area's rows.
 * @param log the turn's log
 * @param roster the agents
 * @param todo the to-do list
 * @param now the wall clock
 * @param frame the spinner's frame
 * @param columns the left region's columns
 * @param isFallback whether no pane is docked (the branches show)
 * @param message the engine's spinner message, when it names a pause
 * @param hintOf the key a running call can go to the background with, when the engine offered it (its pill, 7.11)
 * @returns the rows, top to bottom
 */
export function liveArea(
  log: StepLog,
  roster: readonly RosterAgent[],
  todo: readonly TodoItem[],
  now: number,
  frame: number,
  columns: number,
  isFallback: boolean,
  message?: string | null,
  hintOf: (id: string) => string | undefined = () => undefined
): Part[][] {
  const width = textCells(columns, !isFallback)
  // One clock (13.9): the typed turn's own start, the time its one receipt will show.
  const elapsed = log.startedAt === null ? 0 : Math.max(0, now - log.startedAt)
  const asked = log.steps.find(s => s.isRunning && log.asking.includes(s.id))

  // The engine's dialog is its own signal, and the pane's pill says NEEDS YOU: the left draws no row of its own (9.3).
  if (asked !== undefined) return []
  // WAITING is for the API alone: a rate limit or a retry (7.10).
  if (message !== undefined && message !== null && PAUSE.test(message)) return [waitingRow(elapsed, [{ t: message, color: TOKEN.dim }], width)]

  const running = roster.filter(a => a.state === 'running' && a.parent === null).length
  const steps = log.steps.length + log.dropped
  // Claude answered and its background agents still run: the turn is not over, and its receipt waits for them (7.12).
  // The left stays quiet: docked the pane head says so, with no pane the band above the prompt does (7.11).
  if (!log.isTurnRunning && waitingOn(roster, log.turnNo) > 0) return []

  const said = log.said.length > 0 ? log.said.replace(/[.!?…:]+$/, '') : steps === 0 ? 'Thinking' : 'Working'
  const rows = liveRows({ elapsedMs: elapsed, frame, sentence: said, agents: running, steps }, width)

  // A running step the engine lets go to the background says so on its row, the engine's pill drawing nothing (7.11).
  const stateOf = (id: string): string => {
    const key = hintOf(id)

    return key === undefined ? 'running' : `running · ${key}`
  }

  if (!isFallback) {
    const hinted = log.steps.filter(s => s.isRunning && s.kind !== 'agent' && hintOf(s.id) !== undefined)

    return [...rows, ...hinted.map((s, i) => branchRow(s.kind, s.subject, stateOf(s.id), i === hinted.length - 1, width))]
  }

  const doing = log.steps.filter(s => s.isRunning && s.kind !== 'agent').map(s => ({ kind: s.kind, subject: s.subject, state: stateOf(s.id) }))
  const done = todo.filter(t => t.state === 'completed').length
  const current = todo.find(t => t.state === 'in_progress')
  const branches = [...doing, ...(current === undefined ? [] : [{ kind: 'todo', subject: current.text, state: `${done} of ${todo.length}` }])]

  return [...rows, ...branches.map((b, i) => branchRow(b.kind, b.subject, b.state, i === branches.length - 1, width))]
}
