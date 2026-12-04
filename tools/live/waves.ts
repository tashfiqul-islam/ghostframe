// Step 16: a typed turn that launches two batches of background agents and keeps going after its first engine turn
// ends (an agent's report starts the next engine turn, which carries the typed turn on). It watches the pane head, the
// timeline's launch rows and the stats row through both batches, and the launch blocks Claude Code itself draws.
import { hasReceipt, isDialogUp, layoutOf, leftRows, paneRows, pillOf, rowsMatching, timelineRows } from './checks.ts'
import { startTurn, TURN_MS } from './harness.ts'
import { textOf, type Capture } from './screen.ts'
import type { Suite } from './steps.ts'

/** One typed prompt: a fixed failure, then two waves of background agents, each wave ending the engine turn. */
export const WAVES_PROMPT: string =
  'Do these in order and keep going on your own. ' +
  '1: run `git check-ignore -q tmp.log` (it exits 1, that is expected), then append *.log to .gitignore and run it again. ' +
  '2: launch 9 background agents in one message, descriptions "Verifier v3-01" to "Verifier v3-09", each with run_in_background true and the prompt "run git status --short, wait 20 seconds, and reply with the word ok". Then end your turn with one short sentence and wait. ' +
  '3: when they have reported, launch 8 more the same way, "Verifier v3-10" to "Verifier v3-17", end your turn with one short sentence and wait. ' +
  '4: when those have reported, sum up in one sentence.'

const LAUNCHED = /\d+ background agents? launched/
// The footer says so while Claude Code works on something: the typed turn is not over.
const WORKING = /esc to interrupt/

const quote = (row: string | undefined): string => (row === undefined ? '(none)' : `“${row.trim()}”`)

/** The text of every row of a capture. */
const rowsAll = (cap: Capture): string[] => leftRows(cap).concat(paneRows(cap))

export const waves: Suite = {
  id: 'K',
  widths: [200, 280],
  steps: ['16'],
  async run(s, stepOf) {
    const sixteen = stepOf('16')
    let shot = 0
    const keep = async (name: string): Promise<Capture> => sixteen.keep(await s.capture(`step16-${String(++shot).padStart(2, '0')}-${name}`))

    await startTurn(s, WAVES_PROMPT)
    const seen = new Set<string>()
    const until = Date.now() + TURN_MS * 2
    let quietSince: number | undefined
    let doneWorkingSince: number | undefined
    const stuck = new Set<string>()
    let final: Capture | undefined

    // A capture whenever a state not seen yet shows: the pill's word, how many launch blocks are on screen, whether a
    // receipt is drawn and whether Claude Code is working. The run ends once it has stood idle for 25 s after both
    // launch blocks.
    while (Date.now() < until && seen.size < 40) {
      const cap = await s.screen('watch')

      if (isDialogUp(cap)) {
        await s.key('enter')
        continue
      }

      const all = textOf(cap)
      const launches = rowsAll(cap).filter(r => LAUNCHED.test(r)).length
      const isWorking = WORKING.test(all)
      const state = `${pillOf(cap)?.word ?? 'none'}/${String(launches)}/${hasReceipt(cap) ? 'receipt' : 'open'}/${isWorking ? 'working' : 'idle'}`

      // The head reads DONE while Claude Code works: a moment between two engine turns is not it, three seconds is.
      const isDoneWhileWorking = pillOf(cap)?.word === 'DONE' && isWorking

      doneWorkingSince = isDoneWhileWorking ? (doneWorkingSince ?? Date.now()) : undefined
      if (doneWorkingSince !== undefined && Date.now() - doneWorkingSince >= 3_000) stuck.add(state)
      if (!seen.has(state)) {
        seen.add(state)
        await keep(state.replaceAll('/', '-'))
      }
      // Idle for 25 s, with no agent still running (the second batch sleeps 20 s), after both launch lists and a receipt.
      const isRunning = rowsAll(cap).some(r => /▸ running|Waiting on \d+ agents?/.test(r))

      quietSince = !isWorking && !isRunning && launches >= 2 && hasReceipt(cap) ? (quietSince ?? Date.now()) : undefined
      if (quietSince !== undefined && Date.now() - quietSince >= 25_000) {
        final = cap
        break
      }
      await new Promise<void>(next => setTimeout(next, 1_000))
    }

    if (final === undefined) {
      sixteen.expect('both launch blocks came and the turn ended', false, `states seen: ${[...seen].join(', ')}`)

      return
    }

    const last = await keep('final')

    sixteen.note('the states the pane head passed through', [...seen].join(', '))
    sixteen.expect('the head never reads DONE for 3 s while Claude Code works', stuck.size === 0, stuck.size === 0 ? 'never' : [...stuck].join(', '))
    sixteen.expect(
      'at the end the pane head is DONE',
      layoutOf(last).pane === undefined || pillOf(last)?.word === 'DONE',
      `pill: ${pillOf(last)?.word ?? '(none)'}`
    )

    // The stats row: every count keeps its words; the row drops whole counts, never a label (8.2).
    const stats = paneRows(last).find(r => /^\s+\d+ steps?/.test(r))
    const counts = (stats ?? '').trim().split(/ {2,}/)

    sixteen.expect('the stats row keeps a label on every count', stats !== undefined && counts.slice(0, -1).every(c => /^(\d+|no) \S+/.test(c)), quote(stats))
    // The summary never leads with a failure that was fixed: the stats row says how many were, and the fixed one is not named.
    const summary = paneRows(last).find((_, i, all) => /▐ . \w+ ▌/.test(all[i - 1] ?? ''))

    const isStanding = /failed step|still failing/.test(stats ?? '')

    sixteen.expect(
      'the head summary names a failure only while one still stands (the stats row counts it)',
      !/ failed\s*$/.test(summary ?? '') || isStanding,
      `${quote(summary)} · ${quote(stats)}`
    )
    // Under each launch list the engine draws, one blank row before the answer (7.14); the list itself is the engine's.
    const left = leftRows(last)
    const ends = left.flatMap((r, y) => (/^\s*└ Verifier v3-\d\d\s*$/.test(r) ? [y] : []))

    sixteen.expect(
      'a blank row under each launch list the engine draws',
      ends.length > 0 && ends.every(y => /^[\s│]*$/.test(left[y + 1] ?? 'x')),
      ends.map(y => `“${(left[y + 1] ?? '').trim()}”`).join(' ')
    )
    const timeline = timelineRows(last)

    sixteen.note('the timeline rows at the end', timeline.map(r => `${r.glyph} ${r.text.trim()}`).join(' | '))
    sixteen.note(
      'the launch rows the engine draws',
      rowsMatching(left, LAUNCHED)
        .map(r => r.text.trim())
        .join(' | ')
    )
  }
}
