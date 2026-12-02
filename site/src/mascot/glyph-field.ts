// The glyph field: the mascot set in JetBrains Mono on the 8 x 16 cell grid, drawn to <canvas>.
// A canvas is not an LCP candidate, so the field never competes with the hero mascot or the headline.
// Data: field.json, copied from the handoff (docs/design/website/handoff/build/field.json); field.spec.ts holds its
// shape. The footer's script imports both when the footer nears view and calls drawField() with its canvas.
// The painting is the handoff's (docs/design/website/handoff/build/field-render.ts), moved into a worker
// (glyph-field-worker.ts): at 4x CPU it is a 100 ms task, which must not hold the main thread. This module reads the
// cell, the face and the fonts from the page (ADR 0015) and hands the canvases to the worker.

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

/** One @font-face of the mono stack, as the worker rebuilds it: a worker sees none of the page's fonts. */
export interface Face {
  family: string
  src: string
  /** Its other descriptors, keyed as FontFace takes them (weight, unicodeRange, sizeAdjust). */
  descriptors: Record<string, string>
}

/** What the worker needs to paint: everything the page computed, and the canvases it now owns. */
export interface Job {
  /** The call's number, which the worker's reply carries back. */
  id: number
  field: Field
  cellW: number
  cellH: number
  dpr: number
  /** The canvas font for the glyphs: the mono stack at its medium weight and the field's type size. */
  face: string
  /** The face to wait for (loadFace). */
  load: string
  faces: Face[]
  canvases: OffscreenCanvas[]
  /**
   * Each canvas's filter, in the field's 1120 px pixels (its --field-filter, as the hero's bloom sets it), or 'none'.
   * At least one is 'none': the worker paints that one and copies it, filtered, into the others.
   */
  filters: string[]
}

/** The worker's one reply to a job: done, or the error that stopped it, as `name: message`. */
export type Reply = { id: number } & ({ painted: true } | { error: string })

/** A token's value from tokens.css, as the page computed it; a missing token is an error. */
function token(name: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  if (value === '') throw new Error(`tokens.css has no ${name}`)
  return value
}

/** The families of the mono stack, unquoted, in order. */
const monoFamilies = (): string[] =>
  token('--mono')
    .split(',')
    .map(family => family.trim().replace(/^['"]|['"]$/g, ''))

/**
 * The face the field waits for: the first family of the mono stack (the self-hosted JetBrains Mono) at the field's
 * weight and size. The local fallback faces further down the stack are left out: a machine without the font behind a
 * `local()` source makes `fonts.load` reject with a NetworkError, which would blank the field.
 */
export const loadFace = (): string => {
  const family = token('--mono').split(',')[0]!.trim()
  return `${token('--weight-mono-medium')} ${token('--type-field')} ${family}`
}

/** A descriptor's CSS name to its FontFace key: font-weight is weight, size-adjust is sizeAdjust. */
const descriptorKey = (name: string): string => name.replace(/^font-/, '').replace(/-(\w)/g, (_, c: string) => c.toUpperCase())

/**
 * The page's @font-face rules for the mono stack's families, read from its stylesheets, so the worker sets the glyphs
 * in the same faces (and, when the download fails, the same fallback) as the page would. The first family must have one.
 */
export function monoFaces(): Face[] {
  const families = monoFamilies()
  const faces = [...document.styleSheets]
    .flatMap(sheet => [...sheet.cssRules])
    .filter((rule): rule is CSSFontFaceRule => rule instanceof CSSFontFaceRule)
    .map(rule => {
      const { style } = rule
      const names = Array.from({ length: style.length }, (_, i) => style.item(i)).filter(name => name !== 'font-family' && name !== 'src')
      return {
        family: style.getPropertyValue('font-family').replace(/^['"]|['"]$/g, ''),
        src: style.getPropertyValue('src'),
        descriptors: Object.fromEntries(names.map(name => [descriptorKey(name), style.getPropertyValue(name)]))
      }
    })
    .filter(face => families.includes(face.family))
  if (!faces.some(face => face.family === families[0])) throw new Error(`the page has no @font-face for ${families[0]}`)
  return faces
}

/** The calls the worker has not answered yet, by job id. */
const waiting = new Map<number, { resolve: () => void; reject: (error: Error) => void }>()
let jobs = 0
let worker: Worker | undefined
/** Why the worker could not run, once it could not: every later call fails with it at once. */
let broken: Error | undefined

/**
 * The page's one painter, made on first use and shared by every drawField call (the hero's at load, the footer's
 * later), so a page starts one worker and loads its fonts there once.
 */
function painter(): Worker {
  if (worker) return worker
  worker = new Worker(new URL('./glyph-field-worker.ts', import.meta.url), { type: 'module' })
  // The worker is left idle once done, never terminated: traced at 4x CPU, terminate() held the main thread for 230 to
  // 290 ms while Chrome tore down the worker and its canvases, the very long task the worker is here to avoid.
  worker.addEventListener('message', ({ data }: MessageEvent<Reply>) => {
    const call = waiting.get(data.id)
    if (!call) throw new Error(`the glyph field's worker answered job ${data.id}, which no call waits for`)
    waiting.delete(data.id)
    if ('error' in data) call.reject(new Error(`the glyph field's worker failed: ${data.error}`))
    else call.resolve()
  })
  worker.addEventListener('error', event => {
    const error = new Error(`the glyph field's worker did not run: ${event.message}`)
    broken = error
    for (const call of waiting.values()) call.reject(error)
    waiting.clear()
  })
  return worker
}

/**
 * Hands `targets` to the page's worker, which waits for the field's face and paints the field into them, and sets
 * `data-field-ready="1"` on each once painted. A canvas can be handed over once only: a second call with the same
 * canvas throws the platform's InvalidStateError.
 * @param field the data from field.json
 * @param targets the canvases to paint
 * @returns settles once they are painted; rejects with the worker's error
 */
export async function drawField(field: Field, targets: readonly HTMLCanvasElement[]): Promise<void> {
  if (targets.length === 0) throw new Error('drawField needs a canvas to paint the glyph field into')
  // No OffscreenCanvas transfer (Safari before 16.4): the field stays as the page draws it with no script, unpainted.
  if (!('transferControlToOffscreen' in HTMLCanvasElement.prototype)) return
  if (broken) throw broken

  // Everything that can throw is read before the canvases are handed over: a canvas transferred is the worker's for good.
  const cellW = parseFloat(token('--cell-w'))
  const cellH = parseFloat(token('--cell-h'))
  const dpr = Math.min(2, globalThis.devicePixelRatio)
  const face = `${token('--weight-mono-medium')} ${token('--type-field')} ${token('--mono')}`
  const load = loadFace()
  const faces = monoFaces()
  // No --field-filter is no filter: the footer's field and the hero's sharp copy.
  const filters = targets.map(target => getComputedStyle(target).getPropertyValue('--field-filter').trim() || 'none')
  if (!filters.includes('none')) throw new Error('drawField needs one canvas without a --field-filter to paint the field into')
  // The size is set before the transfer: a canvas handed to a worker keeps the width and height it had.
  const canvases = targets.map(target => {
    target.width = field.cols * cellW * dpr
    target.height = field.rows * cellH * dpr
    return target.transferControlToOffscreen()
  })
  const job: Job = { id: jobs++, field, cellW, cellH, dpr, face, load, faces, canvases, filters }
  const painted = new Promise<void>((resolve, reject) => waiting.set(job.id, { resolve, reject }))
  painter().postMessage(job, canvases)
  await painted
  for (const target of targets) target.dataset['fieldReady'] = '1'
}
