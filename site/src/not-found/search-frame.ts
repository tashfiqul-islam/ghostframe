// The search frame (GLOSSARY: search frame), from the NotFound artboard's place(): the frame snaps to the cell under
// the pointer, centred on it, and is held inside the stage. The CSS moves the frame and counter-moves the layer inside
// it by `transform` from --x and --y, eased by a transition, so the grid and the ghost show only inside the frame. When
// the frame covers the ghost, the link to the landing page shows and takes focus. The page ships the found state (no
// JavaScript, reduced motion); this sets the rest state and follows the pointer, a touch included (the design does not
// cover touch; ruling: as the footer light, plus a tap places it). From --bp-narrow down the stage is the 390 layout
// (no board; owner, 2026-11-30): the 390 hero's 36 x 14 cell frame hunting a ghost lower down a 48 x 32 cell grid, at
// full size, in its own pixels. Above it, the 1440 artboard's pixels, drawn at k = width / 1440.
import { afterFirstFrame } from '../page/first-frame'

interface Point {
  x: number
  y: number
}

interface Geometry {
  /** Where the frame rests, and where the page parks it found. */
  rest: Point
  found: Point
  frame: { width: number; height: number }
  ghost: { left: number; top: number; right: number; bottom: number }
  /** The frame's corner is held between these. */
  min: Point
  max: Point
  /** How far down its own coordinates the stage's first pixel is: the 1440 stage starts under the nav band. */
  top: number
  /** The stage width these pixels are drawn for, scaled to the stage's box; null when drawn at full size. */
  drawnAt: number | null
}

const WIDE: Geometry = {
  rest: { x: 816, y: 224 },
  found: { x: 936, y: 144 },
  frame: { width: 416, height: 320 },
  ghost: { left: 1240, top: 280, right: 1288, bottom: 324 },
  min: { x: 88, y: 112 },
  max: { x: 936, y: 448 },
  top: 96,
  drawnAt: 1440
}

const NARROW: Geometry = {
  rest: { x: 48, y: 32 },
  found: { x: 48, y: 224 },
  frame: { width: 288, height: 224 },
  ghost: { left: 264, top: 368, right: 312, bottom: 412 },
  min: { x: 8, y: 32 },
  max: { x: 88, y: 256 },
  top: 0,
  drawnAt: null
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

export function wireSearchFrame(stage: HTMLElement): void {
  const board = stage.closest<HTMLElement>('[data-search-board]')
  const link = board?.querySelector<HTMLAnchorElement>('[data-found-link]')
  const readout = board?.querySelector<HTMLElement>('[data-frame-readout]')
  const narrowReadout = board?.querySelector<HTMLElement>('[data-frame-readout-narrow]')
  const template = readout?.dataset['frameReadout']
  if (!board || !link || !readout || !narrowReadout || !template) {
    throw new Error('the search stage needs its board, found link and both readouts')
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const bpNarrow = getComputedStyle(document.documentElement).getPropertyValue('--bp-narrow').trim()
  if (!bpNarrow) throw new Error('the search frame needs the --bp-narrow token from tokens.css')
  const narrow = matchMedia(`(max-width: ${bpNarrow})`)
  const geometry = () => (narrow.matches ? NARROW : WIDE)
  // The part of the stage its window shows, in stage pixels: a phone narrower than the 390 stage clips it evenly.
  const fit = stage.parentElement
  if (!fit) throw new Error('the search stage has no window')
  const visible = (box: DOMRect) => {
    const view = fit.getBoundingClientRect()
    return { left: Math.max(0, view.left - box.left), right: Math.min(box.width, view.right - box.left) }
  }

  const place = ({ x, y }: Point) => {
    const { frame, ghost } = geometry()
    stage.style.setProperty('--x', String(x))
    stage.style.setProperty('--y', String(y))
    const found = x <= ghost.left && x + frame.width >= ghost.right && y <= ghost.top && y + frame.height >= ghost.bottom
    board.toggleAttribute('data-found', found)
    link.tabIndex = found ? 0 : -1
    // Both readouts say the same; the CSS shows the one for the layout.
    const text = template.replace('{col}', String(x / 8)).replace('{row}', String(y / 16))
    readout.textContent = text
    narrowReadout.textContent = text
  }

  const follow = (event: PointerEvent) => {
    if (reduced.matches) return
    const { frame, min, max, top, drawnAt } = geometry()
    const box = stage.getBoundingClientRect()
    const k = drawnAt === null ? 1 : box.width / drawnAt
    if (!k) return
    const origin = box.top - top * k
    // At full size, the frame also keeps a cell inside the visible stage, so it and its corners never clip.
    const shown = drawnAt === null ? visible(box) : null
    const minX = shown ? Math.max(min.x, Math.ceil((shown.left + 8) / 8) * 8) : min.x
    const maxX = shown ? Math.max(minX, Math.min(max.x, Math.floor((shown.right - 8 - frame.width) / 8) * 8)) : max.x
    place({
      x: clamp(Math.round(((event.clientX - box.left) / k - frame.width / 2) / 8) * 8, minX, maxX),
      y: clamp(Math.round(((event.clientY - origin) / k - frame.height / 2) / 16) * 16, min.y, max.y)
    })
  }

  const settle = () => place(reduced.matches ? geometry().found : geometry().rest)
  if (!reduced.matches) {
    place(geometry().rest)
    // Transitions switch on once the first frame has drawn the rest state, so the frame does not slide away from the
    // ghost on load. Forcing that layout here instead would run the page's whole first layout inside this script.
    afterFirstFrame(() => stage.toggleAttribute('data-live', !reduced.matches))
  }
  board.addEventListener('pointermove', follow)
  board.addEventListener('pointerdown', follow)
  // A finger lifting also leaves; only a mouse leaving sends the frame back to rest.
  board.addEventListener('pointerleave', event => {
    if (event.pointerType === 'mouse' && !reduced.matches) place(geometry().rest)
  })
  reduced.addEventListener('change', () => {
    settle()
    stage.toggleAttribute('data-live', !reduced.matches)
  })
  // Crossing --bp-narrow swaps the stage's pixels; the frame starts over in the new one, at once: a transition would
  // slide it between two geometries that share no coordinates, and leave it between cells while it ran.
  narrow.addEventListener('change', () => {
    const live = stage.hasAttribute('data-live')
    stage.toggleAttribute('data-live', false)
    settle()
    // The jump lands in this style update, before transitions switch back on.
    void stage.getBoundingClientRect()
    stage.toggleAttribute('data-live', live)
  })
}
