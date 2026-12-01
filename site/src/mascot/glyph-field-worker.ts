// The glyph field's painter, in a dedicated worker so its 100 ms of fillText (at 4x CPU) never holds the main thread.
// The painting is the handoff's (docs/design/website/handoff/build/field-render.ts), unchanged in behaviour; the cell,
// the face and the fonts come from the page in the Job (glyph-field.ts), since a worker has no tokens.css.
import type { Job, Reply } from './glyph-field'

/**
 * The members of a dedicated worker's global scope used here. The site's type-check uses the DOM library, which has no
 * worker scope; `postMessage` takes the transfer list, the worker form, not a window's target origin.
 */
interface WorkerScope {
  fonts: FontFaceSet
  importScripts: unknown
  postMessage(reply: Reply, transfer: Transferable[]): void
  addEventListener(type: 'message', listener: (event: MessageEvent<Job>) => void): void
}

const isWorkerScope = (g: object): g is WorkerScope => 'importScripts' in g && 'fonts' in g
const global: object = globalThis
if (!isWorkerScope(global)) throw new Error('glyph-field-worker.ts runs only in a dedicated worker that has fonts')
const scope = global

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

/**
 * Waits for the field's own face. If its download fails, the field still paints in the face the stack falls back
 * to; any other error, a malformed font string included, is raised.
 * @param fonts the font set to load from
 * @param face the face to wait for
 */
async function faceLoaded(fonts: Pick<FontFaceSet, 'load'>, face: string): Promise<void> {
  try {
    await fonts.load(face)
  } catch (error) {
    // The platform refusing: a download that fails rejects with a NetworkError, and a flaky network must not blank the footer.
    if (!(error instanceof DOMException && error.name === 'NetworkError')) throw error
  }
}

/** A canvas's 2D context. A fresh canvas never refuses one, so a refusal is an error, not a field left unpainted. */
function context(canvas: OffscreenCanvas): OffscreenCanvasRenderingContext2D {
  const c = canvas.getContext('2d')
  if (c === null) throw new Error('a canvas refused its 2d context')
  return c
}

/** How much smaller a filtered copy is drawn before it is scaled back up. */
const BLOOM_SCALE = 4

/** A CSS filter's lengths, given in the field's own pixels, in a canvas's pixels: dpr times as many. */
const inCanvasPixels = (filter: string, dpr: number) => filter.replace(/(\d*\.?\d+)px/g, (_, n: string) => `${Number(n) * dpr}px`)

/**
 * Draws the field once into the first unfiltered target, then copies it into the others through each one's filter (the
 * hero's bloom is blurred here once, not by the compositor on every frame). No buffer of its own: the worker stays
 * alive once done, and a spare canvas would hold about 25 MB at dpr 2 for the page's life.
 */
function paint({ field, cellW, cellH, dpr, face, canvases, filters }: Job): void {
  const first = canvases[filters.indexOf('none')]
  if (first === undefined) throw new Error('the glyph field job has no unfiltered canvas to paint')
  const c = context(first)

  c.scale(dpr, dpr)
  c.font = face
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

  canvases.forEach((target, n) => {
    if (target === first) return
    const copy = context(target)
    const filter = filters[n]!
    if (filter === 'none') {
      copy.drawImage(first, 0, 0)
      return
    }
    // shortcut: the filter runs on a copy at a quarter of the size, then scales back up smoothed, which blurs as much
    // for a sixteenth of the work (at full size, ten pages painting at once held the CPU for seconds); upgrade if a
    // filter ever needs its exact edges.
    const { width, height } = target
    const small = { width: width / BLOOM_SCALE, height: height / BLOOM_SCALE }
    copy.imageSmoothingEnabled = true
    copy.imageSmoothingQuality = 'high'
    copy.filter = inCanvasPixels(filter, dpr / BLOOM_SCALE)
    copy.drawImage(first, 0, 0, small.width, small.height)
    copy.filter = 'none'
    copy.globalCompositeOperation = 'copy'
    copy.drawImage(target, 0, 0, small.width, small.height, 0, 0, width, height)
  })
}

// Every job carries the page's faces; the worker adds them with the first, so a later job loads no font twice.
let facesAdded = false

/** One job: the page's mono faces (the first job only), then the field's own face, then the paint. */
async function run(job: Job): Promise<void> {
  if (!facesAdded) for (const { family, src, descriptors } of job.faces) scope.fonts.add(new FontFace(family, src, descriptors))
  facesAdded = true
  await faceLoaded(scope.fonts, job.load)
  paint(job)
}

scope.addEventListener('message', ({ data }) => {
  run(data).then(
    () => scope.postMessage({ id: data.id, painted: true }, []),
    (error: unknown) => scope.postMessage({ id: data.id, error: error instanceof Error ? `${error.name}: ${error.message}` : String(error) }, [])
  )
})
