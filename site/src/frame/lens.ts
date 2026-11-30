// The lens (GLOSSARY: lens, crosshair, readout; HANDOFF 6.1), from the hero board's place(): the frame snaps to the
// cell under the pointer, held inside the stage, and the layer inside it moves the other way, so the mascot stays put
// while the frame slides over it; the pupils lean toward the pointer, the crosshair follows it with no easing, and two
// readouts name the pointer's cell and the frame's. The handler writes transforms (and the readouts' text) only; the
// CSS eases them: a spring while the pointer drives (data-follow on the hero), 240 ms ease-out back to rest when it
// leaves (handoff-vs-export rows 2 and 3). Points are the board's: the stage's first pixel is the board's 96th row of
// pixels, and below 1440 the stage draws at k = width / 1440. Only a fine hovering pointer drives it, from --bp-narrow
// up: on touch, or in the 390 layout, the frame holds on the eyes and the pupils stay centred (HANDOFF 6.1). Under
// reduced motion the frame jumps (no transition) and the pupils stay centred.

/** Where the frame rests: its corner on the board, column 54, row 9. */
const REST = { x: 432, y: 144 }
/** The stage's first pixel on the board: under the nav band. */
const STAGE_TOP = 96

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
const translate = (x: number, y: number) => `translate(${x}px, ${y}px)`

/** A readout's template from its data-template, filled with a column and a row. */
function filler(readout: HTMLElement): (col: number, row: number) => void {
  const template = readout.dataset['template']
  if (!template) throw new Error('a hero readout has no data-template')
  return (col, row) => {
    const text = template.replace('{col}', String(col)).replace('{row}', String(row))
    if (readout.textContent !== text) readout.textContent = text
  }
}

export function wireLens(hero: HTMLElement): void {
  const lenses = [...hero.querySelectorAll<HTMLElement>('[data-lens]')]
  const image = hero.querySelector<HTMLElement>('[data-lens-image]')
  const pupils = [...hero.querySelectorAll<HTMLElement>('[data-pupil]')]
  const crossX = hero.querySelector<HTMLElement>('[data-crosshair="x"]')
  const crossY = hero.querySelector<HTMLElement>('[data-crosshair="y"]')
  const frameReadout = hero.querySelector<HTMLElement>('[data-lens-readout]')
  const pointerReadout = hero.querySelector<HTMLElement>('[data-pointer-readout]')
  if (lenses.length === 0 || !image || pupils.length !== 2 || !crossX || !crossY || !frameReadout || !pointerReadout) {
    throw new Error('the hero needs its lens, the layer inside it, two pupils, the crosshair and both readouts')
  }
  const offGrid = pointerReadout.dataset['offGrid']
  if (!offGrid) throw new Error('the pointer readout has no data-off-grid')
  const showFrame = filler(frameReadout)
  const showPointer = filler(pointerReadout)

  const bpNarrow = getComputedStyle(document.documentElement).getPropertyValue('--bp-narrow').trim()
  if (!bpNarrow) throw new Error('the lens needs the --bp-narrow token from tokens.css')
  const narrow = matchMedia(`(max-width: ${bpNarrow})`)
  const fine = matchMedia('(hover: hover) and (pointer: fine)')
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')

  const place = (x: number, y: number) => {
    for (const lens of lenses) lens.style.transform = translate(x - REST.x, y - REST.y)
    image.style.transform = translate(REST.x - x, REST.y - y)
    showFrame(x / 8, y / 16)
  }

  // The stage's box, read once per entry rather than on every move; a resize or a scroll moves it, so it is read again.
  let cached: DOMRect | undefined
  const forget = () => (cached = undefined)
  hero.addEventListener('pointerenter', forget)
  addEventListener('resize', forget)
  addEventListener('scroll', forget, { passive: true })

  const follow = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse' || !fine.matches || narrow.matches) return
    // Owner, 2026-11-30: the command block travels with the frame, so the frame holds while the pointer is on it and COPY
    // stays put under the hand; the next move off it follows from wherever the pointer is.
    if (event.target instanceof Element && event.target.closest('[data-command-block]')) return
    cached ??= hero.getBoundingClientRect()
    const box = cached
    const k = box.width / 1440
    if (!k) return
    const px = (event.clientX - box.left) / k
    const sy = (event.clientY - box.top) / k
    const py = sy + STAGE_TOP
    hero.toggleAttribute('data-follow', true)
    place(clamp(Math.round((px - 288) / 8) * 8, 88, 776), clamp(Math.round((py - 224) / 16) * 16, 112, 208))
    if (!reduced.matches) {
      const lean = translate(clamp((px - 720) / 40, -9, 9), clamp((py - 262) / 40, -6, 6))
      for (const pupil of pupils) pupil.style.transform = lean
    }
    crossX.style.transform = `translateX(${Math.round(px)}px)`
    crossY.style.transform = `translateY(${Math.round(sy)}px)`
    showPointer(Math.floor(Math.round(px) / 8), Math.max(0, Math.floor(Math.round(sy) / 16)))
  }

  const leave = () => {
    if (!hero.hasAttribute('data-follow')) return
    hero.removeAttribute('data-follow')
    place(REST.x, REST.y)
    for (const pupil of pupils) pupil.style.transform = translate(0, 0)
    if (pointerReadout.textContent !== offGrid) pointerReadout.textContent = offGrid
  }

  hero.addEventListener('pointermove', follow)
  hero.addEventListener('pointerleave', leave)
  // Into the 390 layout, or the pointer turning coarse: the frame goes back to the eyes at once.
  for (const query of [narrow, fine]) query.addEventListener('change', leave)
}
