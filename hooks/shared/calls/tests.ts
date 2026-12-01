// ─── Shell output: engine noise and test summaries ───────────────────────────
// Shared by the step row (its result says `56 pass` / `3 fail`) and the
// [ TESTS ] card. No imports from the rest of the mod, so anything may use it.

// Terminal escapes: CSI (`ESC [ … final`), OSC (`ESC ] … BEL` or `ESC \`), any other `ESC x`
// sequence, then every C0/C1 control left but \n and \t (\r is turned to \n first).
// oxlint-disable-next-line eslint/no-control-regex -- control characters are the point: this strips them from shell output
const ANSI = /\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[ -/]*[0-~]|[\x00-\x08\x0b-\x1f\x7f-\x9f]/g
// Lines the engine adds to a shell's output that say nothing about the command.
const NOISE = /^[ \t]*Shell cwd was reset to [^\n]*(?:\n|$)/gm

/** Output without the engine's own notes (`Shell cwd was reset to …`). */
export const stripNoise = (t: string): string => t.replace(NOISE, '')

/**
 * Text without terminal escapes or controls but line breaks and tabs: what goes to the clipboard. Copied text is pasted
 * into terminals, where an escape in it (a bracketed-paste end, a title or clipboard write) would act.
 * @param t the text
 * @returns it, its escapes and controls gone
 */
export const withoutControls = (t: string): string => t.replace(/\r\n?/g, '\n').replace(ANSI, '')

// The controls the engine refuses in a Text (it keeps a tab and a line break): C0, DEL and C1.
// oxlint-disable-next-line eslint/no-control-regex -- control characters are the point: this finds them
const CONTROL = /[\x00-\x08\x0b-\x1f\x7f-\x9f]/g

/**
 * Text with every control character drawn as a visible mark, so the engine accepts it and the person sees what was
 * there: C0 as its Control Pictures glyph (ESC as `␛`, BEL `␇`, NUL `␀`, CR `␍`), DEL as `␡`, C1 as `\x85`. A mark
 * takes one cell where the control took none, so text that is measured is measured after this.
 * @param t the text
 * @returns it, the same unless it holds a control
 */
export const showControls = (t: string): string =>
  t.replace(CONTROL, c => {
    const n = c.charCodeAt(0)

    return n < 0x20 ? String.fromCharCode(0x2400 + n) : n === 0x7f ? '␡' : `\\x${n.toString(16)}`
  })

export const clean = (t: string): string => stripNoise(withoutControls(t))

export type TestCounts = { passed: number; failed: number; skipped: number }

const countsIn = (line: string): Partial<Record<'passed' | 'failed' | 'skipped', number>> => {
  const out: Partial<Record<'passed' | 'failed' | 'skipped', number>> = {}

  for (const m of line.matchAll(/(\d+)\s+(passed|passing|pass|failed|failing|fail|errors?|skipped|skip|todo|ignored|pending)\b/gi)) {
    const n = Number(m[1])
    const word = (m[2] ?? '').toLowerCase()
    const key = word.startsWith('pass') ? 'passed' : /^(fail|error)/.test(word) ? 'failed' : 'skipped'

    out[key] = (out[key] ?? 0) + n
  }

  return out
}

const full = (c: Partial<TestCounts>): TestCounts | undefined =>
  c.passed === undefined && c.failed === undefined ? undefined : { passed: c.passed ?? 0, failed: c.failed ?? 0, skipped: c.skipped ?? 0 }

const last = <T>(xs: T[]) => xs[xs.length - 1]

/** A test run's summary counts, from whatever runner printed it; the last summary wins. */
export function parseTests(raw: string): TestCounts | undefined {
  const text = clean(raw)
  const lines = text.split('\n')

  // vitest `Tests  3 failed | 142 passed (145)`, jest `Tests:  1 failed, 9 passed, 10 total`
  const vj = last(lines.filter(l => /^\s*Tests:?\s+\d/.test(l)))

  if (vj !== undefined) return full(countsIn(vj.replace(/\d+\s+total/, '')))

  // pytest `==== 3 failed, 142 passed, 2 skipped in 3.21s ====`
  // Checked piece by piece: one regex with three `.*` backtracks cubically on a long line.
  const py = last(
    lines.filter(l => {
      const t = l.trimEnd()
      const count = /(?<!\d)\d+ (passed|failed|error)/.exec(t)

      return /^=+ /.test(t) && t.endsWith('=') && count !== null && / in [\d.]+s/.test(t.slice(count.index))
    })
  )

  if (py !== undefined) return full(countsIn(py))

  // cargo `test result: ok. 145 passed; 0 failed; 2 ignored; …` (one per crate, summed)
  const cargo = lines.filter(l => l.startsWith('test result: '))

  if (cargo.length > 0) {
    return cargo
      .map(countsIn)
      .reduce<TestCounts>((a, c) => ({ passed: a.passed + (c.passed ?? 0), failed: a.failed + (c.failed ?? 0), skipped: a.skipped + (c.skipped ?? 0) }), {
        passed: 0,
        failed: 0,
        skipped: 0
      })
  }

  // dotnet `Passed!  - Failed:     0, Passed:    12, Skipped:     1, Total:    13`
  const dotnet = last(lines.filter(l => /\bFailed:\s+\d+, Passed:\s+\d+/.test(l)))

  if (dotnet !== undefined) return full(countsIn(dotnet.replace(/\b(Passed|Failed|Skipped):\s+(\d+)/g, '$2 $1')))

  // deno `ok | 12 passed | 0 failed (35ms)`, `FAILED | 10 passed | 2 failed (40ms)`
  const deno = last(lines.filter(l => /^(?:ok|FAILED) \| \d+ passed/.test(l.trim())))

  if (deno !== undefined) return full(countsIn(deno))

  // go `ok  	example.com/a	0.012s` / `FAIL	example.com/b	0.020s`: one line per package, no test counts
  const goLines = lines.filter(l => /^(?:ok|FAIL)\s+\S+\s+(?:[\d.]+s|\(cached\))/.test(l))

  if (goLines.length > 0)
    return { passed: goLines.filter(l => l.startsWith('ok')).length, failed: goLines.filter(l => l.startsWith('FAIL')).length, skipped: 0 }

  // bun `  145 pass` / `  0 fail` / `  2 skip`, playwright `  145 passed (38s)` / `  3 failed`,
  // mocha `  5 passing (12ms)` / `  2 failing` / `  1 pending`
  const tail: Partial<TestCounts> = {}

  for (const l of lines) {
    const m = /^\s*(\d+)\s+(pass|passed|passing|fail|failed|failing|skip|skipped|pending)\b(?:\s*\([\d.]+m?s\))?\s*$/.exec(l)

    if (m !== null) Object.assign(tail, countsIn(`${m[1]} ${m[2]}`))
  }

  return full(tail)
}
