// The glyph field: the mascot set in JetBrains Mono on the 8 x 16 cell grid, drawn to <canvas>.
// A canvas is not an LCP candidate, so the field never competes with the hero mascot or the headline.
// Data: field.json, copied from the handoff (docs/design/website/handoff/build/field.json); field.spec.ts holds its
// shape. The footer's script imports both when the footer nears view and calls drawField() once.
// Copied unchanged in behaviour from docs/design/website/handoff/build/field-render.ts; the cell, the face and its size
// are read from tokens.css (ADR 0015).

/** The field as field.json holds it. */
export interface Field {
  /** Cells across (140). */
  cols: number
  /** Cells down (87). */
  rows: number
  /** The eyes' column (70): the light source. */
  ex: number
  /** The eyes' row (38). */
  ey: number
  /** One string per row, one character per cell; a space is an empty cell. */
  chars: string[]
  /** Base64 of cols x rows bytes: each cell's brightness, 0 to 238. */
  v: string
}

/** A token's value from tokens.css, as the page computed it; a missing token is an error. */
function token(name: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  if (value === '') throw new Error(`tokens.css has no ${name}`)
  return value
}

/**
 * A cell's colour: warm within about 300 px of the eyes, cold phosphor everywhere else. The handoff renderer's own
 * colour maths, kept as it is: it computes a colour per cell, which no token can hold.
 * @param b the cell's brightness, 0 to 238
 * @param dist the cell's distance from the eyes, in px
 * @returns a CSS colour
 */
function tint(b: number, dist: number): string {
  const warm = 0.2 * Math.exp(-((dist / 300) ** 2))
  const cold = 1 - Math.min(1, warm * 5)
  const r = Math.trunc(b * (0.97 + warm - 0.17 * cold))
  const g = Math.trunc(b * (0.95 + warm * 0.5 + 0.06 * cold))
  const bl = Math.min(255, Math.trunc(b * (1.07 - warm + 0.03 * cold)))

  return `rgb(${r},${g},${bl})`
}

/** The field's face: the mono stack at its medium weight and the field's type size. */
const face = (): string => `${token('--weight-mono-medium')} ${token('--type-field')} ${token('--mono')}`

/**
 * Draws the field once into an offscreen canvas, then copies it into every `canvas[data-field]`.
 * Sets `data-field-ready="1"` on <html> when done. Call it after the mono face has loaded.
 * @param field the data from field.json
 * @param root where to look for the canvases
 */
export function paintField(field: Field, root: ParentNode = document): void {
  const targets = root.querySelectorAll<HTMLCanvasElement>('canvas[data-field]')
  if (targets.length === 0) throw new Error('the page has no canvas[data-field] to paint the glyph field into')

  const cellW = parseFloat(token('--cell-w'))
  const cellH = parseFloat(token('--cell-h'))
  const dpr = Math.min(2, globalThis.devicePixelRatio)
  const off = document.createElement('canvas')

  off.width = field.cols * cellW * dpr
  off.height = field.rows * cellH * dpr

  const c = context(off)

  c.scale(dpr, dpr)
  c.font = face()
  c.textAlign = 'center'
  c.textBaseline = 'middle'

  const v = atob(field.v)
  let i = 0

  for (let y = 0; y < field.rows; y++) {
    const row = field.chars[y]!

    for (let x = 0; x < field.cols; x++, i++) {
      const ch = row[x]!

      if (ch === ' ') continue

      const dist = Math.hypot((x - field.ex) * cellW, (y - field.ey) * cellH)

      c.fillStyle = tint(v.charCodeAt(i), dist)
      c.fillText(ch, x * cellW + cellW / 2, y * cellH + cellH / 2)
    }
  }

  for (const target of targets) {
    target.width = off.width
    target.height = off.height
    context(target).drawImage(off, 0, 0)
  }

  document.documentElement.dataset['fieldReady'] = '1'
}

/** A canvas's 2D context. A fresh canvas never refuses one, so a refusal is an error, not a field left unpainted. */
function context(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const c = canvas.getContext('2d')
  if (c === null) throw new Error('a canvas refused its 2d context')
  return c
}

/**
 * The face the field waits for: the first family of the mono stack (the self-hosted JetBrains Mono) at the field's
 * weight and size. The local fallback faces further down the stack are left out: a machine without the font behind a
 * `local()` source makes `document.fonts.load` reject with a NetworkError, which would blank the field.
 */
export const loadFace = (): string => {
  const family = token('--mono').split(',')[0]!.trim()
  return `${token('--weight-mono-medium')} ${token('--type-field')} ${family}`
}

/**
 * Waits for the field's own face, then paints. If that face's download fails, the field still paints in the face the
 * browser falls back to; any other error, a malformed font string included, is raised.
 * @param field the data from field.json
 * @returns a promise that settles once the field is painted
 */
export async function drawField(field: Field): Promise<void> {
  try {
    await document.fonts.load(loadFace())
  } catch (error) {
    // The platform refusing: a download that fails rejects with a NetworkError, and a flaky network must not blank the footer.
    if (!(error instanceof DOMException && error.name === 'NetworkError')) throw error
  }
  paintField(field)
}
