// The demo terminal's text (GLOSSARY: demo), built from the session at build time: the conversation and the five pane
// tabs as lines of runs, laid out on the cell grid as Page-1440-a prints the finished turn. A run is plain terminal text
// or [tone, text], where the tone names the classes Terminal.astro colours. The Sources, Todo and Agents tabs have no
// board; they follow docs/design/cockpit.md 12.24 to 12.26 (plan ruling 15), drawn in the board's style: cards as
// backgrounds rather than half blocks, and no keyboard selection mark.
import type { Session, Step } from '../content/session'

export type Run = string | readonly [string, string]
export type Line = readonly Run[]
export type TabId = Session['pane']['tabs'][number]['id']

/** The pane's width in cells at 12.5 px: its 520 px less 24 px each side (Page-1440-a), where the steps' results end. */
export const PANE_COLS = 63
// The time gutter, nine cells and a space, then the spine and two cells before the conversation's text.
const GUTTER = '         '
// The answer wraps where the board wraps it; the diff card is 73 cells and its lines 72; the table's second column
// ends at 33.
const ANSWER_COLS = 72
const DIFF_COLS = 73
const TABLE_COLS = 33
// The pane's timeline: the axis starts at cell 29; the head's times and the counts' duration end where the board puts
// them, at 61 and 62.
const AXIS_AT = 29
const HEAD_COLS = 61
const COUNTS_COLS = 62

// Every glyph the session prints is one UTF-16 unit and one cell.
const width = (t: string) => t.length
const pad = (n: number) => ' '.repeat(Math.max(0, n))
const runText = (run: Run) => (typeof run === 'string' ? run : run[1])
const lineWidth = (line: Line) => width(line.map(runText).join(''))
/** The runs, then spaces and `right` so that it ends at cell `cols`. */
const flush = (line: Line, right: Run, cols: number): Line => [...line, pad(cols - lineWidth(line) - width(runText(right))), right]
/** A diff line number, two cells wide, or two blanks. */
const cell = (n?: number) => (n === undefined ? '  ' : String(n).padStart(2))
const spine = (...rest: Run[]): Line => [`${GUTTER} `, ['spine', '│'], '  ', ...rest]

/** Greedy word wrap of runs into lines of at most `cols` cells; a run keeps its tone across the break. */
function wrap(runs: readonly Run[], cols: number): Line[] {
  const words = runs.flatMap(run =>
    runText(run)
      .split(' ')
      .map(word => (typeof run === 'string' ? word : ([run[0], word] as const)))
  )
  const lines: Run[][] = [[]]
  for (const word of words) {
    let line = lines[lines.length - 1]!
    if (line.length > 0 && lineWidth(line) + 1 + width(runText(word)) > cols) lines.push((line = []))
    const last = line[line.length - 1]
    // A word joins the run before it when their tones match, so a line is one span per tone, not per word.
    if (last === undefined) line.push(word)
    else if (typeof last === 'string' && typeof word === 'string') line[line.length - 1] = `${last} ${word}`
    else if (typeof last !== 'string' && typeof word !== 'string' && last[0] === word[0]) line[line.length - 1] = [last[0], `${last[1]} ${word[1]}`]
    else line.push(' ', word)
  }
  return lines
}

export function conversation(s: Session): Line[] {
  const { answer } = s
  const { diff, table } = answer
  const tone = { '−': 'err diff-del', '+': 'ok diff-add' } as const
  return [
    [['machine', ` ${s.startedAt}`], ' ', ['accent', '◆'], '  ', ['bright bold', `TURN ${String(s.turn)}`], '  ', ['rule', '─'.repeat(70)]],
    spine(),
    spine(['bright card', `  ❯ ${s.prompt}  `]),
    spine(),
    [['machine-dim', s.thought.duration.padStart(GUTTER.length)], ' ', ['machine', '∴'], '  ', ['dim', 'thought'], '   ', ['dim', s.thought.hint]],
    spine(),
    ...wrap([['bright', answer.lead], answer.rest], ANSWER_COLS).map(line => spine(...line)),
    spine(),
    spine(['bright bold', answer.heading]),
    ...answer.bullets.map(bullet => spine(['dim', '›'], `  ${bullet}`)),
    spine(),
    spine(
      ...flush(
        [
          ['machine diff-head', `  ${diff.lang}  `],
          ['dim diff-head', ` ${diff.folder}`],
          ['bright diff-head', diff.file]
        ],
        ['dim diff-head', `+${String(diff.added)} −${String(diff.removed)}     c copy  `],
        DIFF_COLS
      )
    ),
    ...diff.lines.map(line =>
      spine([line.sign ? tone[line.sign] : 'dim diff', `   ${cell(line.old)}  ${cell(line.new)}  ${line.sign ?? ' '} ${line.text}`.padEnd(DIFF_COLS - 1)])
    ),
    spine(),
    spine(['dim', `${table.head[0]!}${table.head[1]!.padStart(TABLE_COLS - width(table.head[0]!))}   ${table.head[2]!}`]),
    ...table.rows.map(([runner, bun, result]) =>
      spine(`${runner!}${bun!.padStart(TABLE_COLS - width(runner!))}   `, [result!.startsWith('×') ? 'err' : 'ok', result!])
    ),
    spine(),
    [['machine-dim', s.duration.padStart(GUTTER.length)], ' ', ['ok', '✓'], '  ', ['ok bold', s.receipt.state], '   ', ['machine-dim', s.receipt.counts]]
  ]
}

/** The tab row and its underline, `selected` bright over ━ and the others dim over ─. */
function tabs(s: Session, selected: TabId): Line[] {
  const all = s.pane.tabs.map(tab => ({ id: tab.id, text: tab.count ? `${tab.label} ${tab.count}` : tab.label }))
  const row: Run[] = []
  const rule: Run[] = []
  all.forEach((tab, i) => {
    const gap = i === 0 ? '' : '   '
    row.push(gap, tab.id === selected ? ['bright bold', tab.text] : ['dim', tab.text])
    rule.push(gap, tab.id === selected ? ['accent', '━'.repeat(width(tab.text))] : ['rule', '─'.repeat(width(tab.text))])
  })
  return [row, rule, []]
}

const stepTone: Record<Step['kind'], { glyph: string; bar: string; result: string }> = {
  fail: { glyph: 'err', bar: 'err', result: 'err' },
  ok: { glyph: 'ok', bar: 'ok-bar', result: 'machine-dim' },
  agent: { glyph: 'agent', bar: 'agent', result: 'machine-dim' },
  push: { glyph: 'accent', bar: 'accent', result: 'accent' }
}

function timeline(s: Session): Line[] {
  const { head, axis, steps } = s.pane
  const [from, to] = axis
  const axisCells = Math.max(...steps.map(step => step.at + step.len))
  return [
    flush([['ok bold ok-card', ` ✓ ${head.state} `], '  ', ['bright bold', `TURN ${String(s.turn)}`]], ['machine', `${s.startedAt} → ${s.endedAt}`], HEAD_COLS),
    [['bright', head.summary] as const],
    flush([['dim', head.counts.join('    ')]], ['machine-dim', s.duration], COUNTS_COLS),
    [],
    [pad(AXIS_AT), ['dim', `${from}${to.padStart(axisCells - width(from))}`]],
    ...steps.flatMap((step): Line[] => {
      const tone = stepTone[step.kind]
      const title: Line = [[tone.glyph, step.glyph], ` ${step.title}`]
      const bar: Line = [...title, pad(AXIS_AT + step.at - lineWidth(title)), [tone.bar, '━'.repeat(step.len)]]
      const line = flush(bar, [tone.result, step.result], PANE_COLS)
      return step.detail
        ? [
            line,
            [
              ['spine', '└ '],
              ['dim', step.detail]
            ]
          ]
        : [line]
    })
  ]
}

function files(s: Session): Line[] {
  const { total, added, removed, note, rows } = s.pane.files
  // The added count ends five cells before the removed one, which ends at the pane's edge.
  const counts = (line: Line, plus: number, minus?: number): Line => [
    ...flush(line, ['ok', `+${String(plus)}`], PANE_COLS - 5),
    ['err', minus === undefined ? '     ' : `−${String(minus)}`.padStart(5)]
  ]
  return [
    counts([['bright', total]], added, removed),
    [['dim', note]],
    [],
    ...rows.map(row => counts([row.byAgent ? ['agent', '◇ '] : '  ', ['dim', row.folder], ['bright', row.file]], row.added, row.removed)),
    [],
    [
      ['agent', '◇'],
      ['dim', ' changed by an agent']
    ]
  ]
}

function sources(s: Session): Line[] {
  const { read, cited, note, rows } = s.pane.sources
  return [
    [['bright', read], '   ', ['dim', cited]],
    [['dim', note]],
    [],
    ...rows.flatMap((row): Line[] => [
      flush([['machine', `${row.mark} ${row.host}`], '   ', ['bright', row.title]], [row.status >= 400 ? 'err bold' : 'dim', String(row.status)], PANE_COLS),
      [['dim', `    ${row.url}`]]
    ])
  ]
}

function todo(s: Session): Line[] {
  const { done, note, items } = s.pane.todo
  const mark = { done: ['ok', '✓'], current: ['accent', '▸'], open: ['dim', '○'] } as const
  const finished = items.filter(item => item.state === 'done').length
  return [
    flush([['bright', done]], ['dim', note], PANE_COLS),
    [['ok-bar', '━'.repeat(Math.round((PANE_COLS * finished) / items.length))]],
    [],
    ...items.map((item): Line => [mark[item.state], '  ', [item.state === 'done' ? 'dim' : 'bright', item.text]])
  ]
}

function agents(s: Session): Line[] {
  const { count, state, note, rows } = s.pane.agents
  return [
    [['bright', count], '   ', ['dim', state]],
    [['dim', note]],
    ...rows.flatMap((row): Line[] => [
      [],
      flush([['agent', row.glyph], ' ', ['bright', row.name]], ['dim', `${row.steps}   ${row.duration.padStart(6)}`], PANE_COLS),
      flush(['    ', ['ok', '✓'], ' ', ['machine', row.last.tool], ` ${row.last.text}`], ['machine-dim', row.last.state], PANE_COLS)
    ])
  ]
}

const bodies: Record<TabId, (s: Session) => Line[]> = { timeline, files, sources, todo, agents }

export function pane(s: Session, tab: TabId): Line[] {
  return [...tabs(s, tab), ...bodies[tab](s)]
}

/** The lines as plain text, one per row. */
export function text(lines: readonly Line[]): string {
  return lines.map(line => line.map(runText).join('')).join('\n')
}

const escape = (t: string) => t.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

/**
 * The lines as a <pre>'s HTML: one span per toned run, built here so no formatter's line break lands inside the pre.
 * `mark(row)` gives attributes for every run of a row; a marked row's plain text that draws takes a span too.
 */
export function html(lines: readonly Line[], mark: (row: number) => string = () => ''): string {
  return lines
    .map((line, row) => {
      const attrs = mark(row)
      // A lit row's runs carry their text for the unlit layer drawn over them (Terminal.astro's playback).
      const own = (t: string) => (attrs.includes(' data-light') ? `${attrs} data-unlit="${escape(t).replaceAll('"', '&quot;')}"` : attrs)
      return line
        .map(run => {
          if (typeof run !== 'string') return `<span class="${run[0]}"${own(run[1])}>${escape(run[1])}</span>`
          return attrs && run.trim() ? `<span${own(run)}>${escape(run)}</span>` : escape(run)
        })
        .join('')
    })
    .join('\n')
}

/** The beat each row of the conversation and the Timeline tab lands on as the turn plays. */
export interface Beats {
  conversation: (row: number) => string
  timeline: (row: number) => string
  /** The last beat, the receipt's. */
  last: number
}

// The turn header, a spine, the prompt card and a spine: there before the turn plays.
const STARTED_ROWS = 4
// Above the Timeline's steps: the tab row and its rule, a blank, the head card's three rows, a blank and the axis.
const TIMELINE_HEAD = 8

const land = (beat: number) => ` data-land="${String(beat)}"`

/**
 * The playback (HANDOFF 7.1; Motion "session plays"): after the prompt types, rows land one beat apart. The
 * conversation's rows after the prompt land in order from beat 1, the receipt last; the Timeline's steps land on beats
 * 1 to 9, a step's detail with its step; the head card lands and the tab row lights with the receipt.
 */
export function beats(s: Session): Beats {
  const last = conversation(s).length - STARTED_ROWS
  const steps = s.pane.steps.flatMap((step, i) => (step.detail ? [i + 1, i + 1] : [i + 1]))
  return {
    conversation: row => (row < STARTED_ROWS ? '' : land(row - STARTED_ROWS + 1)),
    timeline: row => {
      if (row < 2) return `${land(last)} data-light`
      if (row >= 3 && row <= 5) return land(last)
      const step = steps[row - TIMELINE_HEAD]
      return step === undefined ? '' : land(step)
    },
    last
  }
}
