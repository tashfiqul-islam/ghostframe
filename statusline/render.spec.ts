// The renderer's layout rules (docs/design/statusline.md): widths, fixed columns, meters, thresholds, the mark, icons
// off, unknown values, and its speed.
import { describe, expect, test } from 'bun:test'
import { join } from 'node:path'

import { STATUS, TOKEN } from '../hooks/shared/look/palette.ts'
import { widthOf as cellsOf } from '../hooks/shared/look/width.ts'
import { factsOf } from './facts.ts'
import { widthOf } from './io.ts'
import { HOT, MIN_W, fallback, len, mark, meter, render } from './render.ts'
import type { Facts, Options, Seg } from './render.ts'
import { EMPTY, NORMAL, PRESSURE } from './samples.ts'
import { specEnv } from './testenv.ts'
import { timed } from '../tests/support/prepush.ts'

const timing = timed(test)

const ON: Options = { icons: true, slab: false }
const STATES: [string, Facts][] = [
  ['normal', NORMAL],
  ['pressure', PRESSURE],
  ['empty', EMPTY]
]
const TILES: readonly string[] = [STATUS.tileCalm, STATUS.tileWarm, STATUS.tileHot]

type Cell = { ch: string; fg: string | undefined; bg: string | undefined }
// One cell per code point: every glyph the design draws is one cell wide.
const cells = (row: readonly Seg[] | undefined): Cell[] => (row ?? []).flatMap(s => Array.from(s.t, ch => ({ ch, fg: s.fg, bg: s.bg })))
const text = (row: readonly Seg[] | undefined): string =>
  cells(row)
    .map(c => c.ch)
    .join('')
const at = (f: Facts, w = 200, o: Options = ON): Cell[][] => render(f, w, o).map(cells)

// The first cell of each tile: its ▏ edge.
const edges = (row: Cell[]): number[] => row.flatMap((c, i) => (c.ch === '▏' ? [i] : []))
// Where a run of text starts in a row.
const startOf = (row: Cell[], s: string): number =>
  row
    .map(c => c.ch)
    .join('')
    .indexOf(s)

describe('widths', () => {
  test('every COLUMNS from 90 to 300: rows exactly W wide, the last tile ending on the last cell', () => {
    for (let cols = 90; cols <= 300; cols++) {
      const w = widthOf({ COLUMNS: String(cols) })

      expect(w).toBe(Math.min(cols - 4, 210))
      for (const [, f] of STATES) {
        const rows = render(f, w, ON)

        if (w < MIN_W) {
          expect(rows.length).toBe(1)
          expect(len(rows[0] ?? [])).toBeLessThanOrEqual(w)
          continue
        }
        expect(rows.length).toBe(2)
        for (const row of rows) {
          expect(len(row)).toBe(w)
          // The last tile's surface reaches the last cell of W.
          expect(TILES).toContain(cells(row).at(-1)?.bg ?? '')
        }
      }
    }
  })

  test('the longest names at every W from 60 to 160: nothing thrown, every row within W', () => {
    const json = {
      model: { display_name: 'Claude Opus 4.6 (1M context)' },
      workspace: { current_dir: '/x/abcdefghijklmnopqrstuvwx' },
      context_window: { used_percentage: 40 }
    }
    const long = factsOf(json, { branch: 'a-twenty-cell-branch', dirty: true }, {}, Date.now())

    expect([long.model, long.repo]).toEqual(['Opus 4.6 (1M context)', 'abcdefghijklmnopqrstuvwx'])
    for (let w = 60; w <= 160; w++) {
      for (const f of [long, { ...PRESSURE, model: long.model, repo: long.repo, branch: long.branch }]) {
        for (const o of [ON, { icons: false, slab: false }, { icons: true, slab: true }]) {
          for (const row of render(f, w, o)) expect(cellsOf(row.map(s => s.t).join(''))).toBeLessThanOrEqual(w)
        }
      }
    }
  })

  test('padding narrows W by two cells per side, and GF_MAXW moves the cap', () => {
    expect(widthOf({ COLUMNS: '200', GF_PADDING: '1' })).toBe(194)
    expect(widthOf({ COLUMNS: '400' })).toBe(210)
    expect(widthOf({ COLUMNS: '400', GF_MAXW: '300' })).toBe(300)
  })

  test('below 90 cells: one plain line that never overflows', () => {
    for (let w = 20; w < MIN_W; w++) {
      for (const [, f] of STATES) {
        const rows = render(f, w, ON)

        expect(rows.length).toBe(1)
        expect(len(rows[0] ?? [])).toBeLessThanOrEqual(w)
      }
    }
    expect(text(render(NORMAL, 80, ON)[0])).toBe('Opus 5.5 · ghostframe main ● · ctx 41% · 5h 34% · wk 8%')
  })
})

describe('fixed columns', () => {
  test('each left column starts at the same cell in every state', () => {
    for (const w of [100, 139, 140, 200, 210]) {
      const starts = STATES.map(([, f]) => {
        const [r1] = at(f, w)
        const row = r1 ?? []

        return [startOf(row, 'Opus 5.5'), startOf(row, 'ghostframe')]
      })

      for (const s of starts) expect(s).toEqual(starts[0] ?? [])
    }
  })

  test("each tile's number starts on its meter's first cell", () => {
    for (const w of [100, 160, 200]) {
      for (const [, f] of STATES) {
        const [r1 = [], r2 = []] = at(f, w)

        for (const e of edges(r1)) {
          expect(r1[e + 3]?.ch).not.toBe(' ')
          expect(r2[e + 3]?.ch).toBe('▮')
          expect(r2[e + 2]?.ch).toBe(' ')
        }
      }
    }
  })

  test('icons off keeps every column and tile where it is, with no icon cells', () => {
    for (const w of [100, 200]) {
      for (const [, f] of STATES) {
        const on = at(f, w, { icons: true, slab: false })
        const off = at(f, w, { icons: false, slab: false })

        expect(edges(off[0] ?? [])).toEqual(edges(on[0] ?? []))
        expect(startOf(off[0] ?? [], 'ghostframe')).toBe(startOf(on[0] ?? [], 'ghostframe'))
        expect(
          off
            .flat()
            .map(c => c.ch)
            .join('')
        ).not.toMatch(/[\uE000-\uF8FF]/)
      }
    }
  })

  test('the slab adds a 2-cell margin and paints every cell', () => {
    const rows = at(NORMAL, 200, { icons: true, slab: true })

    for (const row of rows) {
      expect(row.slice(0, 2).map(c => c.ch)).toEqual([' ', ' '])
      expect(row.every(c => c.bg !== undefined)).toBe(true)
    }
    expect(at(NORMAL, 200)[0]?.[0]?.bg).toBeUndefined()
  })
})

describe('meters', () => {
  const W = 20
  const lit = (p: number): number => meter(p, W, null, STATUS.tileCalm).filter(s => s.fg === TOKEN.machine || s.fg === TOKEN.warn || s.fg === TOKEN.err).length

  test('fill at 0, 1, 59, 60, 84, 85, 99 and 100%', () => {
    expect([0, 1, 59, 60, 84, 85, 99, 100].map(lit)).toEqual([0, 0, 12, 12, 17, 17, 20, 20])
  })

  test('pace sits where an even burn would be, never past the last cell', () => {
    const paceAt = (pace: number): number => meter(10, W, pace, STATUS.tileCalm).findIndex(s => s.fg === TOKEN.textBright)

    expect([0, 1, 59, 60, 84, 85, 99, 100].map(paceAt)).toEqual([0, 0, 11, 12, 16, 17, 19, 19])
    expect(meter(10, W, null, STATUS.tileCalm).some(s => s.fg === TOKEN.textBright)).toBe(false)
  })

  test('unlit blocks are quieter at 25, 50 and 75%', () => {
    const quarters = meter(0, W, null, STATUS.tileCalm).flatMap((s, i) => (s.fg === STATUS.meterQuarter ? [i] : []))

    expect(quarters).toEqual([5, 10, 15])
  })

  test('threshold colours: teal under 60, amber 60 to 84, red from 85', () => {
    const tone = (p: number): string | undefined => meter(p, W, null, STATUS.tileCalm)[0]?.fg

    expect([59, 60, 84, 85, 100].map(tone)).toEqual([TOKEN.machine, TOKEN.warn, TOKEN.warn, TOKEN.err, TOKEN.err])
    const surface = (p: number): [string | undefined, string | undefined] => {
      const f: Facts = { ...NORMAL, ctx: { pct: p, reset: null, pace: null } }
      const [r1 = []] = at(f)
      const e = edges(r1)[0] ?? 0

      return [r1[e]?.fg, r1[e]?.bg]
    }

    expect(surface(59)).toEqual([STATUS.edgeCalm, STATUS.tileCalm])
    expect(surface(60)).toEqual([TOKEN.warn, STATUS.tileWarm])
    expect(surface(84)).toEqual([TOKEN.warn, STATUS.tileWarm])
    expect(surface(85)).toEqual([TOKEN.err, STATUS.tileHot])
  })
})

describe('the mark', () => {
  const eyes = (p: number): string[] => [mark(p)[0][1]?.bg ?? '', mark(p)[0][4]?.bg ?? '']

  test('a fixed 6 × 2 slot', () => {
    for (const p of [0, 70, 90]) for (const row of mark(p)) expect(len(row)).toBe(6)
  })

  test('HOT, where a limit is almost out, is the threshold the eyes turn red at', () => {
    expect(eyes(HOT)).toEqual([STATUS.eyeHot, STATUS.eyeHot])
    expect(eyes(HOT - 1)).toEqual([STATUS.eyeWarm, STATUS.eyeWarm])
  })

  test('eyes green under 60, amber 60 to 84, red from 85', () => {
    expect(eyes(59)).toEqual([STATUS.eyeCalm, STATUS.eyeCalm])
    expect(eyes(60)).toEqual([STATUS.eyeWarm, STATUS.eyeWarm])
    expect(eyes(84)).toEqual([STATUS.eyeWarm, STATUS.eyeWarm])
    expect(eyes(85)).toEqual([STATUS.eyeHot, STATUS.eyeHot])
  })

  test('the highest of context, 5-hour and week drives the eyes; unknown is calm', () => {
    const eyeIn = (f: Facts): string | undefined => at(f)[0]?.[1]?.bg

    expect(eyeIn(EMPTY)).toBe(STATUS.eyeCalm)
    expect(eyeIn({ ...EMPTY, week: { pct: 85, reset: null, pace: null } })).toBe(STATUS.eyeHot)
    expect(eyeIn({ ...EMPTY, five: { pct: 60, reset: null, pace: null } })).toBe(STATUS.eyeWarm)
    expect(eyeIn(PRESSURE)).toBe(STATUS.eyeHot)
  })
})

describe('states and notes', () => {
  test('unknown readings show "—" and an empty meter, never 0%', () => {
    const [r1 = [], r2 = []] = at(EMPTY)
    const row1 = r1.map(c => c.ch).join('')

    expect(row1.match(/—/g)?.length).toBe(3)
    expect(row1).not.toContain('0%')
    expect(r2.some(c => c.ch === '▮' && (c.fg === TOKEN.machine || c.fg === TOKEN.textBright))).toBe(false)
  })

  test('"no edits yet" at +0 −0, and the session timer when there is no cache', () => {
    expect(text(render(EMPTY, 200, ON)[0])).toContain('no edits yet')
    expect(text(render({ ...EMPTY, elapsed: '28m' }, 200, ON)[1])).toContain('session 28m')
    expect(text(render({ ...EMPTY, elapsed: '28m' }, 100, ON)[1])).toContain('28m')
    expect(text(render(EMPTY, 200, ON)[1])).not.toContain('session')
  })

  test('pressure notes at 200: compacts at 95%; the 5-hour window almost out, what is left with the reset', () => {
    const row = text(render(PRESSURE, 200, ON)[0])

    expect(row).toContain('compacts at 95%')
    expect(row).toContain('9% left ↻ 38m')
    expect(row).not.toContain('ahead')
  })

  test('notes shorten step by step as the tiles narrow, labels first', () => {
    const seen = new Set<string>()

    for (let w = 210; w >= MIN_W; w--) {
      const row = text(render(PRESSURE, w, ON)[0])

      if (row.includes('9% left ↻ 38m')) seen.add('full')
      if (row.includes('9% left ↻38m')) seen.add('short reset')
      if (row.includes('9% left') && !row.includes('↻')) seen.add('left')
      if (row.includes(' at 95%') && !row.includes('compacts')) seen.add('at 95%')
      if (row.includes('5H') || row.includes('CTX')) seen.add('short label')
    }
    expect([...seen].toSorted()).toEqual(['at 95%', 'full', 'left', 'short label', 'short reset'])
  })

  test('narrow: no rules, no effort word, short labels, the reset only on a red budget', () => {
    const n = text(render(NORMAL, 120, ON)[0])
    const n2 = text(render(NORMAL, 120, ON)[1])
    const p = text(render(PRESSURE, 120, ON)[0])

    expect(n).not.toContain('│')
    expect(n2).not.toContain('medium')
    expect(n).toContain('CTX')
    expect(n).not.toContain('↻')
    expect(p).toContain('↻')
  })

  test('a PR that needs you replaces the changes column in its colour', () => {
    const red = render(PRESSURE, 200, ON)
    const amber = render({ ...PRESSURE, pr: { n: 7, state: 'pending' } }, 200, ON)

    expect(text(red[0])).toContain('PR #23')
    expect(red[1]?.find(s => s.t === 'changes requested')?.fg).toBe(TOKEN.err)
    expect(amber[1]?.find(s => s.t === 'pending')?.fg).toBe(TOKEN.warn)
    expect(text(red[0])).not.toContain('+9.3k')
  })
})

// The limit states (docs/design/statusline.md, Limit states), for the 5-hour and the week tile alike.
describe('limit states', () => {
  // A tile's two rows of cells (0 context, 1 the 5-hour window, 2 the week), from its ▏ edge to the next.
  const tileAt = (f: Facts, n: number, w = 200): [Cell[], Cell[]] => {
    const [r1 = [], r2 = []] = at(f, w)
    const from = edges(r1)
    const [start, end] = [from[n] ?? 0, from[n + 1] ?? r1.length]

    return [r1.slice(start, end), r2.slice(start, end)]
  }
  const chars = (cs: readonly Cell[]): string => cs.map(c => c.ch).join('')
  const bar = (cs: readonly Cell[]): Cell[] => cs.filter(c => c.ch === '▮')

  for (const [key, n, label, reset] of [
    ['five', 1, '5-HOUR', '1h 12m'],
    ['week', 2, 'WEEK', 'Wed']
  ] as const) {
    const withReading = (r: Facts['five']): Facts => ({
      ...NORMAL,
      ctx: { pct: 41, reset: null, pace: null },
      five: { pct: 30, reset: '3h', pace: 40 },
      week: { pct: 20, reset: 'Mon', pace: 30 },
      [key]: r
    })

    test(`${label} normal: the percentage, the label and the pace block, as before`, () => {
      const [top, bottom] = tileAt(withReading({ pct: 40, reset, pace: 50 }), n)

      expect(chars(top)).toContain(`40%  ${label}`)
      expect(bar(bottom).filter(c => c.fg === TOKEN.textBright)).toHaveLength(1)
    })

    test(`${label} almost out: red, what is left in place of the pace, no pace block`, () => {
      const f = withReading({ pct: 97, reset, pace: 50, left: 3 })
      const [top, bottom] = tileAt(f, n)

      expect(chars(top)).toContain(`97%  ${label}`)
      expect(chars(top)).toContain(`3% left ↻ ${reset}`)
      expect(chars(top)).not.toContain('ahead')
      expect(top.find(c => c.ch === 'l')?.fg).toBe(TOKEN.err)
      expect(bar(bottom).some(c => c.fg === TOKEN.textBright)).toBe(false)
      expect(chars(tileAt(withReading({ pct: 99, reset, pace: 50, left: 0.4 }), n)[0])).toContain('<1% left')
    })

    test(`${label} limit reached: LIMIT REACHED with the reset, no percentage, a full red bar, red eyes`, () => {
      const f = withReading({ pct: 100, reset, pace: 50, state: 'reached' })
      const [top, bottom] = tileAt(f, n)

      expect(chars(top)).toMatch(new RegExp(`LIMIT REACHED · (resets (in )?|↻ )${reset}`))
      expect(chars(top)).not.toContain('%')
      expect(chars(top)).not.toContain(label)
      expect(bar(bottom).length).toBeGreaterThan(10)
      expect(bar(bottom).every(c => c.fg === TOKEN.err)).toBe(true)
      expect(at(f)[0]?.[1]?.bg).toBe(STATUS.eyeHot)
    })

    test(`${label} limit reached: the form shortens with the tile, the reset kept to the last`, () => {
      const f = withReading({ pct: 100, reset, pace: null, state: 'reached' })
      const seen = new Set<string>()

      for (let w = 220; w >= MIN_W; w--) {
        const row = text(render(f, w, ON)[0])

        if (row.includes(`LIMIT REACHED · resets`)) seen.add('resets')
        if (row.includes(`LIMIT REACHED · ↻ ${reset}`)) seen.add('reached ↻')
        if (row.includes(`LIMIT ↻`)) seen.add('limit ↻')
      }
      expect(seen.has('reached ↻') || seen.has('resets')).toBe(true)
      expect(seen.has('limit ↻')).toBe(true)
      expect(fallback(f, 200)).toContain(key === 'five' ? '5h LIMIT' : 'wk LIMIT')
    })

    test(`${label} after the reset: no reading, \`new window\`, an unlit bar; never 0% or the old 100%`, () => {
      const f = withReading({ pct: null, reset: null, pace: null, state: 'new' })
      const [top, bottom] = tileAt(f, n)

      expect(chars(top)).toContain(`—    ${label}`)
      expect(chars(top)).toContain('new window')
      expect(chars(top)).not.toContain('%')
      expect(bar(bottom).every(c => c.fg !== TOKEN.err && c.fg !== TOKEN.textBright)).toBe(true)
      expect(fallback(f, 200)).toContain(key === 'five' ? '5h —' : 'wk —')
    })
  }

  test('99.6% from Claude Code reads 99% and almost out at every width, never 100% or LIMIT', () => {
    const now = Date.UTC(2026, 10, 26, 12, 0, 0)
    const f = factsOf(
      { rate_limits: { five_hour: { used_percentage: 99.6, resets_at: Math.floor(now / 1000) + 3600 } } },
      null,
      { five_hour: { used_percentage: 99.6, resets_at: Math.floor(now / 1000) + 3600 } },
      now
    )

    for (let w = 220; w >= MIN_W; w -= 7) {
      const row = text(render(f, w, ON)[0])

      expect(row).not.toContain('100%')
      expect(row).not.toContain('LIMIT')
    }
    expect(text(render(f, 200, ON)[0])).toContain('<1% left')
  })
})

describe('speed', () => {
  timing('the renderer itself: 1,000 renders at under 2 ms each', () => {
    const t0 = performance.now()

    for (let i = 0; i < 1000; i++) render(i % 2 === 0 ? NORMAL : PRESSURE, 90 + (i % 121), ON)

    expect((performance.now() - t0) / 1000).toBeLessThan(2)
  })

  // The warm path only: back to back, git cached. After an idle gap Bun's own start is ~103 ms on Windows
  // (docs/design/statusline.md, "Measured"), which no ceiling here could hold.
  timing('a whole run of main.ts, warm and git cached, takes under 100 ms (median of 5)', () => {
    const main = join(import.meta.dir, 'main.ts')
    const stdin = Buffer.from(JSON.stringify({ workspace: { current_dir: join(import.meta.dir, '..') }, context_window: { used_percentage: 41 } }))
    const env = specEnv({ ...process.env, COLUMNS: '204', GF_FIXTURE: undefined, GF_DEBUG: undefined })
    const run = (): number => {
      const t0 = performance.now()
      const r = Bun.spawnSync([process.execPath, main], { stdin, env })

      expect(r.exitCode).toBe(0)
      expect(r.stdout.toString()).toContain('CONTEXT')

      return performance.now() - t0
    }

    run()
    run()
    const times = Array.from({ length: 5 }, run).toSorted((a, b) => a - b)

    expect(times[2] ?? Number.POSITIVE_INFINITY).toBeLessThan(100)
  })
})
