// The pane (spec 8.1 to 8.4, 8.12): the tabs, the head card, the timeline with its ruler and bars, the detail drawer,
// the key hints and the wordmark. Pure: cockpit/pane.tsx draws what these return.
import { dim, kindCell, sp, TONE } from '../../shared/look/bits'
import type { Tone } from '../../shared/look/bits'
import type { Part } from '../../shared/parts'
import type { PillState } from '../../shared/look/palette'
import { isCommandTurn } from '../../shared/look/format'
import { GLYPH } from '../../shared/look/glyphs'
import { PILL, TINT, TOKEN } from '../../shared/look/palette'
import { cutCommand, cutPath, cutTitle } from '../../shared/look/paths'
import { sparkline } from '../../shared/look/trace'
import { widthOf } from '../../shared/look/width'
import { wrapWords } from '../../shared/look/wrap'
import { clipMiddle } from '../../shared/text'
import { count, duration } from '../../shared/look/format'

/** The cells a row's parts take. */
const partsWidth = (parts: readonly Part[]) => parts.reduce((n, p) => n + widthOf(p.t), 0)

/** Parts padded with spaces to `width` cells, or cut there. */
export function fit(parts: readonly Part[], width: number): Part[] {
  const out: Part[] = []
  let used = 0

  for (const p of parts) {
    if (used >= width) break

    const t = used + widthOf(p.t) <= width ? p.t : cutTitle(p.t, width - used)

    out.push({ ...p, t })
    used += widthOf(t)
  }

  return used < width ? [...out, sp(width - used)] : out
}

/** A row cut to `width` cells when it is wider; a narrower one is left as it is. */
export const cutRow = (parts: readonly Part[], width: number): Part[] => (partsWidth(parts) > width ? fit(parts, width) : [...parts])

/**
 * `left` with `right` held at the row's right end, exactly `width` cells. The left never touches the right (5.7): one
 * that would reach it is cut a cell short, so a cut label and the column after it keep a space between them.
 */
export function spread(left: readonly Part[], right: readonly Part[], width: number): Part[] {
  const room = width - partsWidth(right)
  const isPadded = right.find(p => p.t.length > 0)?.t.startsWith(' ') !== false

  return isPadded || partsWidth(left) < room ? [...fit(left, room), ...right] : [...fit(left, room - 1), sp(1), ...right]
}

// ─── 8.1 Tabs ─────────────────────────────────────────────────────────────────

/** The five tabs, in order (8.1). */
export type Tab = 'timeline' | 'files' | 'sources' | 'todo' | 'agents'

/** The tabs' counts (8.1): `todo` undefined is `—`, no to-do list yet. */
export type TabCounts = { files: number; sources: number; todo: { done: number; total: number } | undefined; agents: number }

/**
 * The tab strip (8.1): the labels with their counts, the active one `textBright`, bold, over an accent `━`; the
 * others `dim` over a `hairline` `─`. Keys `1` to `5` switch them while the pane has the keyboard.
 * @param active the tab shown
 * @param counts the counts
 * @returns the two rows
 */
export function tabRows(active: Tab, counts: TabCounts): Part[][] {
  const labels: [Tab, string][] = [
    ['timeline', 'TIMELINE'],
    ['files', `FILES ${counts.files}`],
    ['sources', `SOURCES ${counts.sources}`],
    ['todo', `TODO ${counts.todo === undefined ? '—' : `${counts.todo.done}/${counts.todo.total}`}`],
    ['agents', `AGENTS ${counts.agents}`]
  ]
  const top: Part[] = [sp(2)]
  const under: Part[] = [sp(2)]

  labels.forEach(([tab, label], i) => {
    const isActive = tab === active

    if (i > 0) {
      top.push(sp(3))
      under.push(sp(3))
    }

    top.push(isActive ? { t: label, color: TOKEN.textBright, bold: true } : { t: label, color: TOKEN.dim })
    under.push(isActive ? { t: GLYPH.bar.repeat(widthOf(label)), color: TOKEN.accent } : { t: GLYPH.rule.repeat(widthOf(label)), color: TOKEN.hairline })
  })

  return [top, under]
}

// ─── Cards in the pane ───────────────────────────────────────────────────────

/** A pane card's edges (8.2): from the second cell to the last but one, half cells in the card's colour. */
const paneEdge = (glyph: string, color: string, width: number, inset = 1): Part[] => [sp(inset), { t: glyph.repeat(width - inset - 1), color }]

/** A row inside a pane card: the card's colour from the second cell, the content from the third. */
function inCard(parts: readonly Part[], width: number, bg: string = TOKEN.paneCard): Part[] {
  return [sp(1), ...fit([sp(1), ...parts], width - 2).map(p => ({ ...p, bg: p.bg ?? bg }))]
}

/** A card of rows in the pane, with its two edges. */
export function paneCard(rows: readonly (readonly Part[])[], width: number): Part[][] {
  return [paneEdge(GLYPH.edgeTop, TOKEN.paneCard, width), ...rows.map(r => inCard(r, width)), paneEdge(GLYPH.edgeBottom, TOKEN.paneCard, width)]
}

// ─── 8.2 Head card ───────────────────────────────────────────────────────────

const PILL_WORD: Record<PillState, [string, string, string]> = {
  done: [GLYPH.ok, 'DONE', TOKEN.ok],
  live: [GLYPH.live, 'LIVE', TOKEN.accent],
  failed: [GLYPH.fail, 'FAILED', TOKEN.err],
  needsYou: [GLYPH.needs, 'NEEDS YOU', TOKEN.warn],
  plan: [GLYPH.agent, 'PLAN', TOKEN.machine],
  agent: [GLYPH.agent, 'AGENT', TOKEN.agent],
  interrupted: [GLYPH.interrupted, 'INTERRUPTED', TOKEN.muted]
}

/** A state pill (8.2): the glyph and state word, bold, on the pill's background, with half-cell ends `▐` `▌`. */
export function pill(state: PillState): Part[] {
  const [g, word, color] = PILL_WORD[state]
  const bg = PILL[state]

  return [
    { t: GLYPH.pillStart, color: bg },
    { t: ` ${g} ${word} `, color, bold: true, bg },
    { t: GLYPH.pillEnd, color: bg }
  ]
}

/**
 * `TURN 7`, `TURN` muted and the number bright; a slash command's turn, which has no number, `COMMAND` (7.1).
 * @param turnNo the turn's key
 * @returns the parts
 */
export function turnParts(turnNo: number): Part[] {
  return isCommandTurn(turnNo)
    ? [{ t: 'COMMAND', color: TOKEN.muted }]
    : [
        { t: 'TURN', color: TOKEN.muted },
        { t: ` ${turnNo}`, color: TOKEN.textBright, bold: true }
      ]
}

/** One count on the head card's stats row (8.2): its number in `text` (`no` for none), its words `dim`. */
export type Stat = { n: number; word: string; color?: string }

/** The head card's facts (8.2). */
export type Head = {
  state: PillState
  turnNo: number
  /** Said in place of `TURN n` by a turn with no number of its own (`REPORT · Fix wave · from turn 1`). */
  label?: string
  /** The time range at the right: `10:14:02 → 10:16:46`, `… → now`. */
  range: string
  summary: string
  /** The sparkline's levels, 0 to 7, the whole turn. */
  spark: readonly number[]
  failedBuckets?: ReadonlySet<number>
  stats: readonly Stat[]
  duration: string
}

/** The stats row's items as parts: each count in `text` (`no` for none), its words `dim`, 4 cells between items. */
const statParts = (items: readonly Stat[]): Part[] =>
  items.flatMap((s, i): Part[] => [
    ...(i > 0 ? [sp(4)] : []),
    { t: s.n === 0 ? 'no' : String(s.n), color: s.color ?? TOKEN.text },
    s.color === undefined ? dim(` ${s.word}`) : { t: ` ${s.word}`, color: s.color }
  ])

/**
 * The head card (8.2): the pill, `TURN n` and the range; the summary; the sparkline; the stats, 4 cells apart, the
 * duration at the right (accent while live, warn while it waits on you).
 * @param h the head's facts
 * @param width the pane's columns
 * @returns the rows, edges included
 */
export function headCard(h: Head, width: number): Part[][] {
  const inner = width - 3
  const timeColor = h.state === 'live' ? TOKEN.accent : h.state === 'needsYou' ? TOKEN.warn : TOKEN.machineDim
  // Short of room, whole items go from the least important end (the list's last), never one's label alone: the first
  // stays, cut if it must. One cell stays free before the duration.
  const room = inner - widthOf(h.duration) - 1
  let kept = h.stats

  while (kept.length > 1 && partsWidth(statParts(kept)) > room) kept = kept.slice(0, -1)

  const stats = statParts(kept)

  return paneCard(
    [
      spread(
        [...pill(h.state), sp(2), ...(h.label === undefined ? turnParts(h.turnNo) : [{ t: h.label, color: TOKEN.muted }])],
        [{ t: h.range, color: TOKEN.machine }],
        inner
      ),
      [{ t: h.summary, color: TOKEN.textBright }],
      sparkline(h.spark, h.failedBuckets),
      spread(stats, [{ t: h.duration, color: timeColor }], inner)
    ],
    width
  )
}

// ─── 8.3 The timeline ────────────────────────────────────────────────────────

// The columns (6.2): the select column and its space, the label, 2 cells, the track, 2 cells, the status, 1 at the end.
const LABEL_AT = 2
// The status column: the state glyph, then the time right-aligned (`✓  1m 07s`, `●  9m 36s`, `×     21s`).
const STATUS_CELLS = 9
// The track takes what a 72-column pane leaves past a 32-cell label (24 cells), up to 28; under 64 columns it goes.
const TRACK_MAX = 28
const TRACK_FROM = 64
const TRACK_SHARE = 48

/**
 * Where the pane's columns fall at this width (6.2): the track's cells (24 at 72, 28 from 76, none under 64), the
 * status column's 9, and the label's, which takes every cell they leave.
 * @param width the pane's columns
 * @returns the cells of each
 */
export function columns(width: number): { label: number; track: number; status: number } {
  const trackCells = width < TRACK_FROM ? 0 : Math.min(TRACK_MAX, width - TRACK_SHARE)
  const label = width - LABEL_AT - (trackCells > 0 ? trackCells + 2 : 0) - 2 - STATUS_CELLS - 1

  return { label: Math.max(1, label), track: trackCells, status: STATUS_CELLS }
}

/** The track's first cell, counting from 0: after the label column and its 2 cells. */
const trackAt = (width: number): number => LABEL_AT + columns(width).label + 2

/** A bar on the track (8.3): from and to, in ms into the turn, and its colour. */
export type Bar = { from: number; to: number; color: string }

/**
 * A bar as track cells (8.3): `━`, with `╺` / `╸` where it starts or ends on a half cell. The now-line `┊` fills an
 * empty cell at the current time.
 * @param bar the bar, or none
 * @param spanMs the turn's length the track stands for
 * @param cells the track's cells
 * @param nowAt the now-line's cell, while the turn is live
 * @returns the track's parts
 */
export function track(bar: Bar | undefined, spanMs: number, cells: number, nowAt?: number): Part[] {
  const halves = cells * 2
  const h0 = bar === undefined || spanMs <= 0 ? -1 : Math.floor((bar.from / spanMs) * halves)
  const h1 = bar === undefined || spanMs <= 0 ? -1 : Math.max(h0 + 1, Math.ceil((bar.to / spanMs) * halves))
  const on = (h: number) => h >= h0 && h < h1
  const out: Part[] = []

  for (let c = 0; c < cells; c++) {
    const l = on(2 * c)
    const r = on(2 * c + 1)
    const t = l && r ? GLYPH.bar : r ? GLYPH.barStart : l ? GLYPH.barEnd : c === nowAt ? GLYPH.folded : ' '

    out.push({ t, color: l || r ? (bar?.color ?? TOKEN.barDone) : TOKEN.spine })
  }

  return out
}

/** A ruler label without its seconds: `10:14:02` reads `10:14`. */
const short = (t: string): string => t.replace(/^(\d\d:\d\d):\d\d$/, '$1')

// The ruler's tick intervals, the smallest one whose ticks fall at least 3 cells apart.
const TICK_MS = [10, 15, 30, 60, 120, 300, 600, 900, 1_800, 3_600, 7_200].map(x => x * 1_000)
const TICK_GAP = 3

/**
 * The ruler (8.3): only its two ends labelled, the turn's start on the track's first cell and `now` (or the end's
 * clock) ending on its last; under them a tick every interval (the smallest of 10 s, 15 s, … 2 h at least 3 cells
 * apart), unlabelled, and one on the last cell. A track too short for both labels drops their seconds (`10:14`).
 * No track (a pane under 64 columns), no ruler.
 * @param from the left label (`10:14:02`)
 * @param to the right label (`10:17:31`, `now`)
 * @param width the pane's columns
 * @param spanMs the turn's length the track stands for
 * @returns the two rows, or none
 */
export function rulerRows(from: string, to: string, width: number, spanMs = 0): Part[][] {
  const cells = columns(width).track

  if (cells === 0) return []

  const every = spanMs > 0 ? (TICK_MS.find(e => (e / spanMs) * cells >= TICK_GAP) ?? spanMs) : 0
  const marks = new Set<number>([0, cells - 1])

  if (every > 0) for (let ms = every; ms < spanMs; ms += every) marks.add(Math.min(cells - 1, Math.round((ms / spanMs) * cells)))

  const ticks = Array.from({ length: cells }, (_, i) => (marks.has(i) ? GLYPH.tick : GLYPH.rule)).join('')
  const [left, right] = widthOf(from) + 1 + widthOf(to) <= cells ? [from, to] : [short(from), short(to)]
  const at = trackAt(width)

  return [
    [sp(at), { t: left, color: TOKEN.dim }, sp(cells - widthOf(left) - widthOf(right)), { t: right, color: TOKEN.dim }],
    [sp(at), { t: ticks, color: TOKEN.hairline }]
  ]
}

/** A group's outcome glyph on the timeline (8.3). */
export type GroupGlyph = 'ok' | 'failed' | 'agent' | 'shipped' | 'blocked' | 'denied' | 'waiting' | 'live' | 'folded' | 'interrupted'

const GROUP_GLYPH: Record<GroupGlyph, Part> = {
  ok: { t: GLYPH.ok, color: TOKEN.ok },
  failed: { t: GLYPH.fail, color: TOKEN.err },
  agent: { t: GLYPH.agent, color: TOKEN.agent },
  shipped: { t: GLYPH.shipped, color: TOKEN.accent },
  blocked: { t: GLYPH.blocked, color: TOKEN.warn },
  denied: { t: GLYPH.denied, color: TOKEN.err },
  waiting: { t: GLYPH.needs, color: TOKEN.warn },
  live: { t: GLYPH.live, color: TOKEN.accent },
  folded: { t: GLYPH.folded, color: TOKEN.spine },
  // The person stopped it (8.3, 13.1): as the receipt says, never `✓`.
  interrupted: { t: GLYPH.interrupted, color: TOKEN.muted }
}

/** A result's tone in the pane (5.7). */

/** A sub-step under an agent (8.3): the running or last step, `▸ shell bun test …  running`. */
export type SubStep = { glyph: 'current' | 'failed' | 'ok'; kind: string; subject: string; result: string; tone: Tone }

/** An agent under its launch group (8.3): `├ ◇ name` with its own bar, and its running or last sub-step. */
export type AgentBar = {
  name: string
  isFailed: boolean
  isRunning: boolean
  bar?: Bar | undefined
  result: string
  /** Its steps so far: the row says `· n steps`, and `+n steps` stands for those before its running or last one. */
  steps?: number
  sub?: SubStep | undefined
}

/** One timeline row (8.3): a group of steps under one of Claude's working sentences. */
export type Group = {
  id?: string
  glyph: GroupGlyph
  title: string
  bar?: Bar | undefined
  result: string
  tone: Tone
  /** The decisive line under a failed or blocked group. */
  detail?: string | undefined
  /** The step a group is titled by, when no sentence names it: its subject is cut in the middle (6.2). */
  step?: { kind: string; subject: string }
  /** A failed group whose failure a later step fixed: it keeps its ×, and may fold. */
  isFixed?: boolean
  agents?: readonly AgentBar[]
  isSelected?: boolean
}

/**
 * The selected row (6.2): `▐` in accent at its first cell, and the whole row on the `selected` tint, one background
 * across it (a part's own background would break it into blocks); the text keeps its own colours.
 */
export function selected(row: readonly Part[]): Part[] {
  const rest = [sp(1), ...row.slice(1)]

  return [{ t: GLYPH.pillStart, color: TOKEN.accent, bg: TINT.selected }, ...rest.map(p => ({ ...p, bg: TINT.selected }))]
}

/**
 * The selected row as drawn under the focus ring. The engine inverts every cell of the focused Button (a `plain` one
 * has no other focus style), so the row is drawn with each part's colours swapped and the inversion shows 6.2's look:
 * the text in its own colours on the `selected` tint, `▐` in accent.
 * @param row the selected row (`selected`)
 * @returns the row to draw inside the focused Button
 */
export function underRing(row: readonly Part[]): Part[] {
  return row.map(p => ({ ...p, color: p.bg ?? TINT.selected, bg: p.color }))
}

/** A suffix's most cells after a label (5.7): cut in the middle, so a branch or a path keeps both ends. */
const RESULT_MAX = 14
// A label keeps at least this many cells before its suffix; with less room the suffix goes.
const LABEL_MIN = 8

/** The status cell (6.2): the state glyph, then the time right-aligned. */
function statusCell(glyph: Part, time: Part): Part[] {
  return [glyph, sp(STATUS_CELLS - 1 - widthOf(time.t)), time]
}

/**
 * A row on the pane's grid (6.2): the select column, the tree lead and the label with its dim suffix, the track, the
 * status. The label is cut at its end, the suffix in its middle; the row is never wider than the pane.
 * @param lead the tree guide and glyph before the label (`├─ ◇ `), or none
 * @param label the label's text and colour
 * @param suffix what it adds after ` · ` (`2 of 14 fail`, `+4 −1`, `5 steps`), '' for none
 * @param trackParts the track's cells, or none for an empty track
 * @param status the status cell's parts, or none
 * @param width the pane's columns
 * @param spanMs the turn's length the track stands for
 * @param nowAt the now-line's cell, while the turn is live
 * @returns the row
 */
function gridRow(
  lead: readonly Part[],
  label: Part,
  suffix: string,
  trackParts: readonly Part[] | undefined,
  status: readonly Part[],
  width: number,
  nowAt?: number,
  step?: { kind: string; subject: string }
): Part[] {
  const { label: labelCells, track: trackCells } = columns(width)
  const room = labelCells - widthOf(lead.map(p => p.t).join(''))
  const tail = suffix.length === 0 ? '' : ` · ${clipMiddle(suffix, RESULT_MAX)}`
  const hasTail = tail.length > 0 && room - widthOf(tail) >= LABEL_MIN
  const space = room - (hasTail ? widthOf(tail) : 0)
  const text = step !== undefined ? `${step.kind} ${cutSubject(step, space - widthOf(step.kind) - 1)}` : cutTitle(label.t, space)
  const labelParts = fit([...lead, { ...label, t: text }, ...(hasTail ? [dim(tail)] : [])], labelCells)
  const trackPart = trackCells === 0 ? [] : [sp(2), ...(trackParts ?? track(undefined, 1, trackCells, nowAt))]

  return fit([sp(LABEL_AT), ...labelParts, ...trackPart, sp(2), ...fit([...status], STATUS_CELLS), sp(1)], width)
}

/** A step's subject cut to its room: a command keeps its end, a path its file name, a page its start. */
const cutSubject = (s: { kind: string; subject: string }, room: number): string =>
  s.kind === 'fetch' || s.kind === 'search'
    ? cutTitle(s.subject, room)
    : s.kind === 'shell' || s.kind === 'test'
      ? cutCommand(s.subject, room)
      : cutPath(s.subject, room)

const SUB_GLYPH: Record<SubStep['glyph'], Part> = {
  current: { t: GLYPH.current, color: TOKEN.accent },
  failed: { t: GLYPH.fail, color: TOKEN.err },
  ok: { t: GLYPH.ok, color: TOKEN.ok }
}

// The tree's guides (6.2): a 3-cell indent per level.
const tee = (isLast: boolean): Part => ({ t: isLast ? `${GLYPH.last}─ ` : `${GLYPH.branch}─ `, color: TOKEN.spine })
const pipe = (isLast: boolean): Part => ({ t: isLast ? '   ' : `${GLYPH.spine}  `, color: TOKEN.spine })
// A result that only counts a group's steps, or says it ran, adds nothing to its bar and its time: no suffix (8.3).
const isNoResult = (r: string): boolean => /^\d+ steps?$/.test(r) || r === 'running' || r === 'done' || r === 'ok'
const timeColor = (glyph: GroupGlyph): string =>
  glyph === 'live'
    ? TOKEN.accent
    : glyph === 'failed' || glyph === 'denied'
      ? TOKEN.err
      : glyph === 'blocked' || glyph === 'waiting'
        ? TOKEN.warn
        : TOKEN.machineDim

/**
 * The timeline (8.3): a tree. One row per group, its label with what its result adds (`· 2 of 14 fail`), its bar, and
 * its status (the outcome glyph and its time); a failed group's `└─` detail line; its agents under a launch as
 * `├─ ◇ name · n steps` rows with their own bars, each folding its earlier steps to `+n steps` above its running or
 * last one. The now-line runs down every empty track cell at the current time while the turn is live.
 * @param groups the groups, in start order
 * @param spanMs the turn's length so far
 * @param width the pane's columns
 * @param isLive whether the turn is live (the now-line shows)
 * @returns the rows
 */
export function timelineRows(groups: readonly Group[], spanMs: number, width: number, isLive: boolean): Part[][] {
  const { label: labelCells, track: cells } = columns(width)
  const nowAt = isLive && cells > 0 ? cells - 1 : undefined
  const bar = (b: Bar | undefined) => (cells === 0 ? undefined : track(b, spanMs, cells, nowAt))
  const rows: Part[][] = []

  for (const g of groups) {
    const labelColor = g.glyph === 'folded' ? TOKEN.dim : TOKEN.text
    const agents = g.agents ?? []
    // A launch's row runs until its last agent ends, live while any runs (8.3): its bar and its time are theirs too.
    const ends = agents.flatMap(a => (a.bar === undefined ? [] : [a.bar.to]))
    const groupBar = g.bar === undefined || ends.length === 0 ? g.bar : { ...g.bar, to: Math.max(g.bar.to, ...ends) }
    const glyph: GroupGlyph = agents.some(a => a.isRunning) ? 'live' : g.glyph
    // A title that already says its result (`3 agents launched`) takes no suffix of it.
    const suffix = g.glyph === 'folded' || !(isNoResult(g.result) || g.title.includes(g.result)) ? g.result : ''
    const ms = groupBar === undefined ? 0 : groupBar.to - groupBar.from
    // A fold's status is its time alone: its `┊` there would read as the now-line beside it.
    const status = statusCell(glyph === 'folded' ? sp(1) : GROUP_GLYPH[glyph], { t: duration(ms), color: glyph === 'folded' ? TOKEN.dim : timeColor(glyph) })
    // The selected row shows its whole label, wrapped under the label column, so a cut one can always be read: its
    // suffix goes when the two do not fit together.
    const lines = g.isSelected === true ? wrapWords(g.title, labelCells) : [g.title]
    const fitsWith = widthOf(lines[0] ?? '') + widthOf(` · ${clipMiddle(suffix, RESULT_MAX)}`) <= labelCells
    const isWhole = g.isSelected === true && (lines.length > 1 || !fitsWith)
    const head = gridRow([], { t: lines[0] ?? '', color: labelColor }, isWhole ? '' : suffix, bar(groupBar), status, width, nowAt, isWhole ? undefined : g.step)

    rows.push(g.isSelected === true ? selected(head) : head)
    // Its first part is the select column's 2 cells, as on a grid row, so `selected` puts its bar there.
    for (const line of lines.slice(1)) rows.push(selected(fit([sp(LABEL_AT), { t: line, color: labelColor }], width)))
    // The decisive line has no bar: it takes the label's and the track's cells, so it can be read (8.3).
    if (g.detail !== undefined) {
      const room = labelCells + (cells > 0 ? cells + 2 : 0) - 3

      rows.push(fit([sp(LABEL_AT), tee(true), dim(cutTitle(g.detail, room))], width))
    }

    agents.forEach((a, i) => {
      const isLast = i === agents.length - 1
      const outcome = a.isRunning ? GROUP_GLYPH.live : a.isFailed ? GROUP_GLYPH.failed : GROUP_GLYPH.ok
      // Its time so far while it runs, in the live colour; ok or err only once it ends.
      const time = { t: a.result, color: a.isRunning ? TOKEN.accent : a.isFailed ? TOKEN.err : TOKEN.ok }
      const steps = a.steps ?? 0

      rows.push(
        gridRow(
          [tee(isLast), { t: `${GLYPH.agent} `, color: TOKEN.agent }],
          { t: a.name, color: TOKEN.text },
          steps > 0 ? count(steps, 'step') : '',
          bar(a.bar),
          statusCell(outcome, time),
          width,
          nowAt
        )
      )

      const s = a.sub

      if (s === undefined) return

      const under = pipe(isLast)
      // Once it reports, its row has said its steps: `reported`, nothing folded above it.
      const isReported = s.kind === 'reported'

      if (isReported) {
        rows.push(
          gridRow(
            [under, tee(true)],
            { t: 'reported', color: TOKEN.dim },
            '',
            bar(undefined),
            statusCell(SUB_GLYPH[s.glyph], { t: clipMiddle(s.result, 7), color: TONE[s.tone] }),
            width,
            nowAt
          )
        )

        return
      }
      if (steps > 1) rows.push(gridRow([under, tee(false)], { t: `+${count(steps - 1, 'step')}`, color: TOKEN.dim }, '', bar(undefined), [], width, nowAt))

      const lead = [under, tee(true), { t: kindCell(s.kind), color: TOKEN.muted }]
      const room = labelCells - widthOf(lead.map(p => p.t).join(''))
      const subject = s.kind === 'fetch' ? cutTitle(s.subject, room) : cutCommand(s.subject, room)

      rows.push(
        gridRow(
          lead,
          { t: subject, color: TOKEN.text },
          '',
          bar(undefined),
          statusCell(SUB_GLYPH[s.glyph], { t: clipMiddle(s.result, 7), color: TONE[s.tone] }),
          width,
          nowAt
        )
      )
    })
  }

  return rows
}

// ─── 8.4 The detail drawer ───────────────────────────────────────────────────

/** What a drawer shows (8.4): the kind and command with its exit, the decisive lines, the keys; or a plain sentence. */
export type Drawer = {
  kind?: string
  command?: string
  exit?: string
  lines?: readonly { glyph: 'failed' | 'ok'; name: string; said: string }[]
  /** Sentences a waiting row's drawer says instead (`Answer in the dialog on the left.`). */
  said?: readonly string[]
  keys?: readonly (readonly [string, string])[]
}

/** A drawer's edges and rows (8.4): on `paneCard`, from the fifth cell, content from the seventh. */
function drawerRow(parts: readonly Part[], width: number, right: readonly Part[] = []): Part[] {
  const inner = width - 6 - 2
  const body = right.length > 0 ? spread(parts, [...right, sp(4)], inner) : fit(parts, inner)

  return [sp(4), ...[sp(2), ...body].map(p => ({ ...p, bg: p.bg ?? TOKEN.paneCard }))]
}

/**
 * The detail drawer (8.4), opened in place under the selected row: its kind and command, the exit at the right, at
 * most 3 decisive lines, the keys; a waiting row's says what it waits for and where to answer.
 * @param d what it shows
 * @param width the pane's columns
 * @returns the rows, edges included
 */
export function drawerRows(d: Drawer, width: number): Part[][] {
  const rows: Part[][] = []

  if (d.kind !== undefined) {
    rows.push(
      drawerRow(
        [
          { t: d.kind.padEnd(8), color: TOKEN.muted },
          { t: d.command ?? '', color: TOKEN.text }
        ],
        width,
        d.exit === undefined ? [] : [{ t: d.exit, color: TOKEN.machineDim }]
      )
    )
  }

  const lines = (d.lines ?? []).slice(0, 3)

  if (lines.length > 0) {
    rows.push(drawerRow([], width))
    for (const l of lines) {
      rows.push(drawerRow([SUB_GLYPH[l.glyph], sp(1), { t: l.name, color: TOKEN.text }, sp(2), { t: l.said, color: TOKEN.text }], width))
    }
  }

  if ((d.said ?? []).length > 0) {
    if (rows.length > 0) rows.push(drawerRow([], width))
    for (const s of d.said ?? []) rows.push(drawerRow(keyed(s), width))
  }

  if ((d.keys ?? []).length > 0) {
    rows.push(drawerRow([], width))
    rows.push(drawerRow(keyParts(d.keys ?? [], 3), width))
  }

  return [
    [sp(4), { t: GLYPH.edgeTop.repeat(width - 6), color: TOKEN.paneCard }],
    ...rows,
    [sp(4), { t: GLYPH.edgeBottom.repeat(width - 6), color: TOKEN.paneCard }]
  ]
}

/** A sentence that starts with a slash command keeps the command in `machine` (`/model switch model now`). */
const keyed = (s: string): Part[] => {
  const m = /^(\/\S+)(.*)$/.exec(s)

  return m === null
    ? [{ t: s, color: TOKEN.text }]
    : [
        { t: m[1] ?? '', color: TOKEN.machine },
        { t: m[2] ?? '', color: TOKEN.dim }
      ]
}

// ─── 8.12 Key hints and the wordmark ─────────────────────────────────────────

/** Keys as hints (8.12): the key in accent, its action dim, `gap` cells apart. */
export function keyParts(keys: readonly (readonly [string, string])[], gap = 4): Part[] {
  return keys.flatMap(([k, a], i): Part[] => [...(i > 0 ? [sp(gap)] : []), { t: k, color: TOKEN.accent }, dim(` ${a}`)])
}

/**
 * The pane's last row (8.12): the keys that work in this view, only while the pane has the keyboard, and the
 * wordmark with the plugin's version at the right on every view.
 * @param keys the view's keys, none while the pane does not have the keyboard
 * @param version the plugin manifest's version, `dev` before a release
 * @param width the pane's columns
 * @returns the row
 */
export function hintRow(keys: readonly (readonly [string, string])[], version: string, width: number, note?: string): Part[] {
  const mark: Part[] = [
    { t: 'ghostframe', color: TOKEN.wordmark },
    { t: ` v${version}`.replace(/^ vdev$/, ' dev'), color: TOKEN.wordmarkVersion },
    sp(width - 71)
  ]
  const left = (shown: readonly (readonly [string, string])[]): Part[] => [
    sp(2),
    ...keyParts(shown),
    ...(note === undefined ? [] : [sp(shown.length > 0 ? HINT_GAP : 0), { t: note, color: TOKEN.dim }])
  ]
  // At least 4 cells before the wordmark (8.12): whole hints drop from the end until the row fits, none is cut.
  let shown = [...keys]

  while (shown.length > 0 && partsWidth(left(shown)) + HINT_GAP > width - partsWidth(mark)) shown = shown.slice(0, -1)

  return spread(left(shown), mark, width)
}

/** The cells between two hints, and the least before the wordmark (8.12). */
const HINT_GAP = 4

/**
 * The pane's rows fitted to its height: the content, blank rows, and the hint row last.
 * @param content the rows from the top
 * @param hint the hint row, undefined for a view with none
 * @param rows the pane's body rows
 * @returns exactly `rows` rows when the content fits
 */
export function framed(content: readonly (readonly Part[])[], hint: readonly Part[] | undefined, rows: number): Part[][] {
  const room = rows - (hint === undefined ? 0 : 1)
  const body = content.slice(0, Math.max(0, room)).map(r => [...r])

  while (body.length < room) body.push([])

  return hint === undefined ? body : [...body, [...hint]]
}
