import { graphemesOf } from '../shared/look/width'
import { cellWidth, vw } from '../shared/text'
import { C } from '../shared/tokens'

// ─── Inline runs ─────────────────────────────────────────────────────────────
/** `cite`: a footnote marker (`¹`), link colour, glued to the word before it. `label`: a URL's label, muted. */
export type Run = { t: string; s: 'plain' | 'bold' | 'italic' | 'code' | 'cite' | 'label' }

/** One coloured piece of a drawn line. */
export type Span = { t: string; color: string; bg?: string; bold?: boolean; italic?: boolean }

/**
 * A run as drawn: code is a padded bright chip, bold is bright, the rest takes `base`.
 * `quiet` (narration between steps): bold and chips step down to the base colour.
 */
export function spanOf(r: Run, base: string, quiet = false): Span {
  switch (r.s) {
    case 'code':
      return { t: ` ${r.t} `, color: quiet ? C.muted : C.textBright, bg: C.surface }
    case 'bold':
      return { t: r.t, color: quiet ? base : C.textBright, bold: true }
    case 'italic':
      return { t: r.t, color: base, italic: true }
    case 'cite':
      return { t: r.t, color: C.link }
    case 'label':
      return { t: r.t, color: C.muted }
    default:
      return { t: r.t, color: base }
  }
}

// A code chip's right padding gives way to punctuation that follows it directly.
const TIGHT = /^[,.;:)!?]/

/**
 * Run `i` of a line as drawn: a chip padded one cell each side, its right pad dropped
 * when punctuation follows directly. The one place this is decided: drawing (`spansOf`)
 * and measuring (`drawnWidth`) both read it, so a measured row is the drawn row.
 */
export function drawnText(runs: readonly Run[], i: number): string {
  const r = runs[i]

  if (r === undefined) return ''
  if (r.s !== 'code') return r.t

  const after = runs[i + 1]

  return after !== undefined && after.s !== 'code' && TIGHT.test(after.t) ? ` ${r.t}` : ` ${r.t} `
}

/** Cells a line of runs takes as drawn. */
export const drawnWidth = (runs: readonly Run[]): number => runs.reduce((n, _, i) => n + vw(drawnText(runs, i)), 0)

/** Runs as drawn, one line's worth: `spanOf` each, chip text from `drawnText`. */
export function spansOf(runs: readonly Run[], base: string, quiet = false): Span[] {
  return runs.map((r, i) => ({ ...spanOf(r, base, quiet), t: drawnText(runs, i) }))
}

// Inline markdown we don't lay out ourselves: links, images, autolinks, bare URLs, html, strike, escapes.
const NOT_SIMPLE_INLINE = /\[|\]|<|>|https?:\/\/|www\.|~~|\\|\$\$/

// ─── Code spans ──────────────────────────────────────────────────────────────
// A code span as the pattern `(`+)[^`]+?\1` found it, found without the pattern: tried at every start in a long run of
// backticks that nothing closes, it read the rest of the text from each one (quadratic on model text). From any place,
// the first span opens with the rest of the run there and closes with the start of the next run, as long as the
// shorter of the two; with no run after, there is none.

/** A code span: where it starts and ends, its backtick run and its body. */
export type CodeSpan = { start: number; end: number; run: string; body: string }

/** The text's backtick runs, each `[start, end)`, in order. */
export const backtickRuns = (s: string): (readonly [number, number])[] => [...s.matchAll(/`+/g)].map(m => [m.index, m.index + m[0].length] as const)

/**
 * The first code span from `from` on, as `(`+)[^`]+?\1` would find it searching from there.
 * @param s the text
 * @param runs its backtick runs (`backtickRuns`)
 * @param from where the search starts
 * @returns the span, or undefined when there is none
 */
export function nextCode(s: string, runs: readonly (readonly [number, number])[], from: number): CodeSpan | undefined {
  let lo = 0
  let hi = runs.length

  while (lo < hi) {
    const mid = (lo + hi) >> 1

    if ((runs[mid]?.[1] ?? 0) <= from) lo = mid + 1
    else hi = mid
  }
  const open = runs[lo]
  const close = runs[lo + 1]

  if (open === undefined || close === undefined) return undefined
  const k = Math.min(open[1] - Math.max(open[0], from), close[1] - close[0])

  return { start: open[1] - k, end: close[0] + k, run: s.slice(open[1] - k, open[1]), body: s.slice(open[1], close[0]) }
}

/**
 * The text cut at its code spans, as `s.split(/((`+)[^`]+?\2)/)` would: text, span, its run, text, and so on.
 * @param s the text
 * @returns the pieces
 */
export function splitCode(s: string): string[] {
  const runs = backtickRuns(s)
  const out: string[] = []
  let last = 0

  for (let c = nextCode(s, runs, 0); c !== undefined; c = nextCode(s, runs, c.end)) {
    out.push(s.slice(last, c.start), s.slice(c.start, c.end), c.run)
    last = c.end
  }
  out.push(s.slice(last))

  return out
}

/**
 * The text without its code spans, as `s.replace(/(`+)[^`]+?\1/g, '')` would leave it.
 * @param s the text
 * @returns the rest
 */
export const withoutCode = (s: string): string =>
  splitCode(s)
    .filter((_, i) => i % 3 === 0)
    .join('')

// Bold and italic, the other inline marks `parseInline` reads: each body stops at its own mark's next character.
const EMPHASIS = /\*\*([^*]+?)\*\*|__([^_]+?)__|\*([^*\s][^*]*?)\*|(?<![\w])_([^_\s][^_]*?)_(?![\w])/g

/** `code`, **bold**, *italic* / _italic_ only; anything else (or unbalanced) → undefined. */
export function parseInline(s: string): Run[] | undefined {
  if (NOT_SIMPLE_INLINE.test(withoutCode(s))) {
    return undefined
  }

  const runs: Run[] = []
  const ticks = backtickRuns(s)
  const re = new RegExp(EMPHASIS)
  let last = 0
  // The next code span and the next emphasis from `last` on, each found again only once `last` passes it: the first
  // to start is the one the single pattern (code first) would have matched there.
  let code = nextCode(s, ticks, 0)
  let mark = re.exec(s)

  for (;;) {
    if (code !== undefined && code.start < last) code = nextCode(s, ticks, last)
    if (mark !== null && mark.index < last) {
      re.lastIndex = last
      mark = re.exec(s)
    }
    const isCode = code !== undefined && (mark === null || code.start <= mark.index)
    const start = isCode ? (code?.start ?? 0) : mark?.index

    if (start === undefined) break
    if (start > last) {
      runs.push({ t: s.slice(last, start), s: 'plain' })
    }

    if (isCode && code !== undefined) {
      runs.push({ t: code.body.trim(), s: 'code' })
      last = code.end
    } else if (mark !== null) {
      if (mark[1] !== undefined || mark[2] !== undefined) runs.push({ t: mark[1] ?? mark[2] ?? '', s: 'bold' })
      else runs.push({ t: mark[3] ?? mark[4] ?? '', s: 'italic' })
      last = mark.index + mark[0].length
    }
  }

  if (last < s.length) {
    runs.push({ t: s.slice(last), s: 'plain' })
  }

  // Leftover markers mean markdown we didn't understand: let the engine draw it.
  if (runs.some(r => r.s !== 'code' && /[`*]|(^|\W)_|_(\W|$)/.test(r.t))) {
    return undefined
  }

  return runs
}

// ─── Wrapping ────────────────────────────────────────────────────────────────
export type Word = Run[]

/** Split runs into words at spaces; a code chip is never split. */
export function toWords(runs: Run[]): Word[] {
  const words: Word[] = []
  let cur: Word = []

  for (const r of runs) {
    if (r.s === 'code') {
      cur.push(r)
      continue
    }

    for (const piece of r.t.split(/( +)/)) {
      if (piece.length === 0) {
        continue
      }

      if (/^ +$/.test(piece)) {
        if (cur.length > 0) {
          words.push(cur)
          cur = []
        }
      } else {
        cur.push({ t: piece, s: r.s })
      }
    }
  }

  if (cur.length > 0) {
    words.push(cur)
  }

  return words
}

/** Cells a run takes on screen: a code chip carries one space of padding each side. */
export const runWidth = (r: Run): number => (r.s === 'code' ? vw(r.t) + 2 : vw(r.t))
const wordWidth = (w: Word) => w.reduce((n, r) => n + runWidth(r), 0)

/** A word wider than `width` broken into pieces that fit, by grapheme: a code chip into chips, each padded. */
function breakWord(word: Word, width: number): Word[] {
  if (wordWidth(word) <= width) return [word]

  const pieces: Word[] = [[]]
  let used = 0

  for (const r of word) {
    const pad = runWidth({ ...r, t: '' })
    let t = ''

    for (const g of graphemesOf(r.t)) {
      if ((used > 0 || t.length > 0) && used + pad + vw(t + g) > width) {
        if (t.length > 0) pieces[pieces.length - 1]?.push({ ...r, t })
        pieces.push([])
        used = 0
        t = ''
      }
      t += g
    }

    if (t.length > 0) {
      pieces[pieces.length - 1]?.push({ ...r, t })
      used += pad + vw(t)
    }
  }

  return pieces.filter(p => p.length > 0)
}

function greedy(words: Word[], width: number): Word[][] {
  const lines: Word[][] = []
  let line: Word[] = []
  let used = 0

  for (const w of words.flatMap(word => breakWord(word, width))) {
    const ww = wordWidth(w)

    if (line.length > 0 && used + 1 + ww > width) {
      lines.push(line)
      line = []
      used = 0
    }

    used += (line.length > 0 ? 1 : 0) + ww
    line.push(w)
  }

  if (line.length > 0) {
    lines.push(line)
  }

  return lines
}

/** Greedy wrap within `width`, then narrow it a little if that avoids a one-word last line. */
export function wrapWords(words: Word[], width: number): Word[][] {
  const base = greedy(words, width)

  if (base.length < 2 || (base[base.length - 1]?.length ?? 0) > 1) {
    return base
  }

  const floor = Math.floor(width * 0.8)

  for (let w = width - 1; w >= floor; w--) {
    const tryLines = greedy(words, w)

    if (tryLines.length === base.length && (tryLines[tryLines.length - 1]?.length ?? 0) > 1) {
      return tryLines
    }
  }

  return base
}

/** Plain text, verbatim line breaks and indentation, word-wrapped to `width` cells. */
export function wrapPlain(text: string, width: number): string[] {
  const out: string[] = []

  for (const rawLine of text.replace(/\r\n?/g, '\n').replace(/\t/g, '  ').split('\n')) {
    const indent = /^ */.exec(rawLine)?.[0] ?? ''
    const body = rawLine.slice(indent.length)

    if (body.length === 0) {
      out.push('')
      continue
    }

    const room = Math.max(1, width - vw(indent))
    let line = ''

    for (const word of body.split(/ +/)) {
      for (const part of hardBreak(word, room)) {
        if (line.length === 0) {
          line = part
        } else if (vw(line) + 1 + vw(part) <= room) {
          line += ` ${part}`
        } else {
          out.push(indent + line)
          line = part
        }
      }
    }

    out.push(indent + line)
  }

  return out
}

function hardBreak(word: string, room: number): string[] {
  if (vw(word) <= room) {
    return [word]
  }

  const parts: string[] = []
  let cur = ''
  let w = 0

  for (const ch of graphemesOf(word)) {
    const cw = cellWidth(ch)

    if (w + cw > room) {
      parts.push(cur)
      cur = ''
      w = 0
    }

    cur += ch
    w += cw
  }

  if (cur.length > 0) {
    parts.push(cur)
  }

  return parts
}
