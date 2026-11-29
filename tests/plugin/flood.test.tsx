import { expect, test } from 'claude-code/testing'

import { FLOOD } from '../fixtures/session-flood'
import { ON, PANE, T0 } from '../support/cockpit'
import { use } from '../support/docked'
import type { Engine, On } from '../support/engine'
import { groupOf, rowsOf, site } from '../support/fallback'
import type { Clock } from '../support/fallback'
import { respond } from '../support/respond'
import { holdTimers } from '../support/clock'

// Spec 13.1 against a real flood: this session's own turn of 455 steps, 80 of them errors, most of them exploratory
// PowerShell (`$t = Get-Content …`, `[IO.File]::ReadAllText(…)`, `foreach …`), the gate run with its output
// redirected, and edits refused until the file was read. On main it drew 34 `✕ still failing` rows.
const ANSWER = 'Cockpit is built.'
const calls = FLOOD.map((s, i) => ({ id: `f${i}`, ...s }))

/** The engine: every call answers as it did in the session, at the time it took. */
function floodEngine(on: On, clock: Clock, placed: boolean): void {
  let isPlaced = false
  on('clock.now', () => ({ value: clock.now }))
  on('ui.open', () => {
    isPlaced = placed

    return { value: placed ? { isPlaced: true } : { isPlaced: false, reason: 'unasked below 144 columns' } }
  })
  on('ui.close', () => {
    isPlaced = false

    return { value: undefined }
  })
  on('ui.panes', () => ({ value: isPlaced ? [{ id: 'cockpit', title: 'cockpit', isShown: true, isFocused: false, isPlaced: true }] : [] }))
  on('agent.list', () => ({ value: [] as never }))
  holdTimers(on)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('ui.render', ($, e) => $.ui.resolve(e).Text({ children: 'engine' }))
  on('tool.call', (_, e) => {
    const c = calls.find(k => k.id === (e as { tool_use_id?: string }).tool_use_id)

    if (c === undefined) throw new Error('a call the fixture does not hold')
    clock.now = T0 + c.at + c.ms

    return c.isError === true ? { isError: true, text: c.text ?? '', result: c.text ?? '' } : { result: { stdout: '', stderr: '' }, text: '' }
  })
}

/** The whole turn, call by call, then its answer. */
async function floodTurn($: Engine, clock: Clock): Promise<void> {
  await $.prompt.submit({ text: 'build Cockpit', wait: false, origin: { kind: 'composer' } })
  await $.turn.start({ text: 'build Cockpit', turnId: 'flood' })

  for (const c of calls) {
    clock.now = T0 + c.at
    await $.session.append(respond([use(c.id, c.tool, c.input)], `m-${c.id}`))
    await $.tool.call({ tool: c.tool, ...c.input, tool_use_id: c.id } as never)
  }

  await $.session.append(respond([{ type: 'text', text: ANSWER }], 'm-answer'))
  clock.now += 1_000
  await $.turn.complete({ answer: ANSWER, durationMs: clock.now - T0, isAborted: false, turnId: 'flood', reason: 'answer' })
}

const answerRows = async ($: Engine, columns: number) => rowsOf($, site('AssistantMessage', 'm-answer', columns, { text: ANSWER, isFirstOfReply: true }))
// 455 calls through the engine take longer than a test's usual 5 seconds.
const LONG = { ...ON, timeoutMs: 120_000 }
// Of the 4 keys left open, only the test run is a check (13.1): `1 still failing`, the 3 others failed steps. At 100
// columns the failed steps and the files drop (7.12); docked at 200 only the files do.
const RECEIPT = /×  FAILED   [⣀-⣿]+   455 steps · 14 fixed · 1 still failing$/
const DOCKED_RECEIPT = /×  FAILED   [⣀-⣿]+   455 steps · 14 fixed · 1 still failing · 3 failed steps$/

test('fallback, 100 columns: three failure rows as they happen, then each stretch counts the rest above its worked node', LONG, async ($, on) => {
  const clock = { now: T0 }
  floodEngine(on, clock, false)
  await floodTurn($, clock)

  const drawn: string[][] = []

  // Only a call that errored can draw a failure row.
  for (const c of calls.filter(k => k.isError === true)) {
    const rows = await rowsOf($, groupOf(c, 100, true))

    if (rows.some(r => /^ {13}× {2}/.test(r))) drawn.push(rows)
  }

  // 19 keys failed, by key and not by attempt: the first three draw their row, once each.
  expect(drawn.map(r => r[0]?.trim())).toEqual([
    // The subject is the statement the key came from, its assignment and redirection gone (5.7, 13.4).
    '×  shell Measure-Command { bun run --cwd tools check }   exit 1',
    '×  edit D:/Projects/ghostframe-v8/hooks/README.md   not read',
    '×  edit D:/Projects/ghostframe-v8/tools/scripts/boundaries.ts   not read'
  ])
  // The rest are counted where each stretch of work closes, directly above its worked node and before the answer, as
  // they first failed (13.1): every key once, none after the answer.
  const sites = [...(await Promise.all(calls.map(async c => rowsOf($, groupOf(c, 100, c.isError === true))))).flat(), ...(await answerRows($, 100))]
  const more = sites.flatMap((r, i) => {
    const n = /^ {13}│ {2}\+ (\d+) more · \/steps 1$/.exec(r)?.[1]

    return n === undefined ? [] : [{ n: Number(n), next: sites[i + 1] ?? '' }]
  })
  // The 15 keys past the first three, the count the receipt gave when it carried this row.
  expect(more.reduce((sum, m) => sum + m.n, 0)).toBe(15)
  for (const m of more) expect(m.next).toMatch(/◇ {2}worked/)
  const answer = await answerRows($, 100)
  expect(answer.slice(answer.findIndex(r => r.includes(ANSWER))).some(r => /more · \/steps/.test(r))).toBe(false)
  expect(answer.at(-1)).toMatch(RECEIPT)
})

test('docked, 200 columns: one failure card for the 1 check still failing, none for the 3 failed steps; the same receipt', LONG, async ($, on) => {
  const clock = { now: T0 }
  floodEngine(on, clock, true)
  await $.command.run({ command: 'cockpit', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 200 } })
  const pane = await $.ui.mount(PANE)
  await floodTurn($, clock)
  const answer = await answerRows($, 127)
  await pane.unmount()

  // Docked the steps leave the transcript: no failure row at any call.
  for (const c of calls.filter(k => k.isError === true)) expect((await rowsOf($, groupOf(c, 127, true))).some(r => r.includes('×'))).toBe(false)

  const card = answer.filter(r => r.includes('×') || r.includes('more · /steps'))
  expect(card.map(r => r.trim())).toEqual([
    '│    × 1 still failing',
    // The statement the key came from, not the joined line and its output plumbing; its result at the right. The
    // edits refused and never made again with an edit tool are failed steps: the card leaves them out (7.8).
    expect.stringMatching(/^│    × test claude plugin test \. +exit 1$/),
    expect.stringMatching(DOCKED_RECEIPT)
  ])
})
