// The search frame (GLOSSARY: search frame), from the NotFound artboard's place(): the frame snaps to the cell under
// the pointer, 208 px left of and 160 px above it, and is held between (88, 112) and (936, 448). The CSS moves the frame
// and counter-moves the layer inside it by `transform` from --x and --y, eased by a transition, so the grid and the
// ghost show only inside the frame. When the frame covers the ghost, the link to the landing page shows and takes
// focus. The page ships the found state (no JavaScript, reduced motion); this sets the rest state and follows the
// pointer, a touch included (the design does not cover touch; ruling: as the footer light, plus a tap places it).

/** Where the artboard rests the frame, and where the page parks it found: both in artboard pixels. */
const REST = { x: 816, y: 224 }
const FOUND = { x: 936, y: 144 }
const FRAME = { width: 416, height: 320 }
const GHOST = { left: 1240, top: 280, right: 1288, bottom: 324 }
/** The stage starts under the nav band, 96 px down the artboard. */
const STAGE_TOP = 96

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

export function wireSearchFrame(stage: HTMLElement): void {
  const board = stage.closest<HTMLElement>('[data-search-board]')
  const link = board?.querySelector<HTMLAnchorElement>('[data-found-link]')
  const readout = board?.querySelector<HTMLElement>('[data-frame-readout]')
  const template = readout?.dataset['frameReadout']
  if (!board || !link || !readout || !template) throw new Error('the search stage needs its board, found link and readout')
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')

  const place = ({ x, y }: { x: number; y: number }) => {
    stage.style.setProperty('--x', String(x))
    stage.style.setProperty('--y', String(y))
    const found = x <= GHOST.left && x + FRAME.width >= GHOST.right && y <= GHOST.top && y + FRAME.height >= GHOST.bottom
    board.toggleAttribute('data-found', found)
    link.tabIndex = found ? 0 : -1
    readout.textContent = template.replace('{col}', String(x / 8)).replace('{row}', String(y / 16))
  }

  const follow = (event: PointerEvent) => {
    if (reduced.matches) return
    // The stage is drawn at k = width / 1440 below 1440 (and from its 1280 px content column below 1024).
    const box = stage.getBoundingClientRect()
    const k = box.width / 1440
    if (!k) return
    const top = box.top - STAGE_TOP * k
    place({
      x: clamp(Math.round(((event.clientX - box.left) / k - 208) / 8) * 8, 88, 936),
      y: clamp(Math.round(((event.clientY - top) / k - 160) / 16) * 16, 112, 448)
    })
  }

  if (!reduced.matches) {
    place(REST)
    // Lay out the rest state before transitions switch on, so the frame does not slide away from the ghost on load.
    stage.getBoundingClientRect()
    stage.toggleAttribute('data-live', true)
  }
  board.addEventListener('pointermove', follow)
  board.addEventListener('pointerdown', follow)
  // A finger lifting also leaves; only a mouse leaving sends the frame back to rest.
  board.addEventListener('pointerleave', event => {
    if (event.pointerType === 'mouse' && !reduced.matches) place(REST)
  })
  reduced.addEventListener('change', () => {
    place(reduced.matches ? FOUND : REST)
    stage.toggleAttribute('data-live', !reduced.matches)
  })
}
