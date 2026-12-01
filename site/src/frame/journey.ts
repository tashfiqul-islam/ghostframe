// The journey (GLOSSARY: frame; D-journey; HANDOFF 6.3; plan rulings 9 and 10): one fixed frame that travels down the
// landing page on the page's scroll timeline, by transform alone. It is the lens at the top, the terminal's border as the
// terminal stands in the middle of the window, the context tile's frame as the tile does, and the ghost's slot from where
// the ghost section pins, holding it while the mascot lands there as the pixel ghost and riding with it after; between
// two stops it moves in a straight line with the scroll. Then, once the section after the ghost's comes into the window
// (an IntersectionObserver), it docks in the slot of the status rail under the ghost (#ghost .line-under), 320 ms
// ease-out (journey.css), and stays there; back above, it undocks. As shares of the journey, scroll 0 to the dock, the
// stops stand at D-journey's 0 / 25 / 60 / 85% (measured at 1440 x 900: 0 / 27.6 / 62.4 / 85.1%).
// Where the stops stand is read when the page's or the window's size changes (a ResizeObserver), never while it scrolls: the scroll
// timeline runs the keyframes, so there is no scroll handler. It runs from 1024 up, with scroll timelines and under
// no-preference; anywhere else each section keeps its own static frame. Its corners take the eye state at the tile.
//
// Ruling (task 15): the keyframes run on a ScrollTimeline from script, not on CSS view() timelines: a leg from one stop
// to the next needs both stops on one timeline, and a view timeline knows only its own subject.

type Box = { x: number; y: number; w: number; h: number }
/** A stop: the scroll offset where the frame stands on it, and its box in the window there. */
type Stop = { at: number; box: Box }
type Draw = (box: Box) => string

const px = (n: number) => `${n.toFixed(2)}px`
const EDGES: Record<string, Draw> = {
  top: b => `translate(${px(b.x)}, ${px(b.y)}) scaleX(${b.w.toFixed(2)})`,
  right: b => `translate(${px(b.x + b.w - 1)}, ${px(b.y)}) scaleY(${b.h.toFixed(2)})`,
  bottom: b => `translate(${px(b.x)}, ${px(b.y + b.h - 1)}) scaleX(${b.w.toFixed(2)})`,
  left: b => `translate(${px(b.x)}, ${px(b.y)}) scaleY(${b.h.toFixed(2)})`
}
const CORNERS: Record<string, Draw> = {
  tl: b => `translate(${px(b.x)}, ${px(b.y)})`,
  tr: b => `translate(${px(b.x + b.w)}, ${px(b.y)})`,
  bl: b => `translate(${px(b.x)}, ${px(b.y + b.h)})`,
  br: b => `translate(${px(b.x + b.w)}, ${px(b.y + b.h)})`
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))

function need(scope: ParentNode, selector: string): HTMLElement {
  const found = scope.querySelector<HTMLElement>(selector)
  if (!found) throw new Error(`the journey needs ${selector} on the page`)
  return found
}

/** How far a section's content still stands below its place while it rises in (index.astro's section enters). */
function rise(el: Element): number {
  const content = el.closest('main section > *')
  return content ? new DOMMatrixReadOnly(getComputedStyle(content).transform).m42 : 0
}

/** An element's box in page coordinates, as it stands once its section has risen into place. */
function pageBox(el: Element): Box {
  const b = el.getBoundingClientRect()
  return { x: b.left, y: b.top + scrollY - rise(el), w: b.width, h: b.height }
}

export function wireJourney(frame: HTMLElement): void {
  const root = document.documentElement
  const lens = need(document, '#top [data-frame]')
  const terminal = need(document, '[data-terminal]')
  const tile = need(document, '[data-usage-tile]')
  const stages = need(document, '[data-ghost-stages]')
  const pin = need(stages, '[data-pin]')
  const cells = need(stages, '[data-still="ghost"] [data-art]')
  const dock = need(stages, '[data-dock]')
  const foot = need(stages, '[data-pin-foot]')
  // The dock stands in the rail's line (GhostStages.astro), which places it.
  const line = need(stages, '.line-under')
  const railGhost = need(line, '[data-status-rail] .row [data-ghost]')
  const lensMover = lens.closest('[data-lens]')
  if (!lensMover) throw new Error('the hero frame stands in no [data-lens]')
  const parts = (selector: string, names: Record<string, Draw>) =>
    Object.entries(names).map(([name, draw]) => ({ el: need(frame, `[${selector}="${name}"]`), draw }))
  const moving = [...parts('data-edge', EDGES), ...parts('data-corner', CORNERS)]
  const layers = [...frame.querySelectorAll<HTMLElement>('[data-corner] > i')]
  if (layers.length !== 4) throw new Error("each of the journey frame's four corners needs its state layer")

  const narrow = getComputedStyle(root).getPropertyValue('--bp-narrow').trim()
  if (!narrow) throw new Error('the journey needs the --bp-narrow token from tokens.css')
  const wanted = matchMedia(`(prefers-reduced-motion: no-preference) and (width > ${narrow})`)
  const timeline = new ScrollTimeline({ source: root, axis: 'block' })
  let running: Animation[] = []
  let past = false
  let pinned = false

  const lensBox = (): Box => {
    // The lens at rest: its box less the pointer's translate (lens.ts), which the stage draws at k.
    const stage = need(document, '#top [data-stage-scaled]')
    const k = stage.getBoundingClientRect().width / stage.offsetWidth
    const moved = new DOMMatrixReadOnly(getComputedStyle(lensMover).transform)
    const b = pageBox(lens)
    return { ...b, x: b.x - moved.m41 * k, y: b.y - moved.m42 * k }
  }

  const draw = () => {
    const height = innerHeight
    const max = root.scrollHeight - height
    // A window as tall as the page leaves the journey nowhere to go: it stands down, the static frames showing, until
    // a resize makes the page scroll again (fix wave item 22).
    if (!(max > 0)) return standDown()
    const centred = (b: Box, from: number): Stop => {
      const at = clamp(b.y + b.h / 2 - height / 2, from, max)
      return { at, box: { ...b, y: b.y - at } }
    }
    const lensStop: Stop = { at: 0, box: lensBox() }
    const terminalStop = centred(pageBox(terminal), 0)
    const tileStop = centred(pageBox(tile), terminalStop.at)
    // The slot: where the pin sticks (--ghost-pin-top down), read from the pin's place in the section, never from the
    // pin itself, which a sticky offset may already have moved. Pinned, the slot holds still for --ghost-pin.
    const pinCss = getComputedStyle(pin)
    const pinTop = parseFloat(pinCss.getPropertyValue('--ghost-pin-top'))
    pinned = pinCss.position === 'sticky'
    const hold = pinned ? parseFloat(pinCss.getPropertyValue('--ghost-pin')) : 0
    if (!(pinTop > 0) || Number.isNaN(hold)) throw new Error('the journey needs --ghost-pin-top and --ghost-pin from tokens.css')
    const pinAt = pageBox(stages).y + parseFloat(getComputedStyle(stages).paddingTop)
    const slot = cells.getBoundingClientRect()
    const slotAt = clamp(pinAt - pinTop, tileStop.at, max)
    const slotBox = { x: slot.left, y: pinAt + slot.top - pin.getBoundingClientRect().top - slotAt, w: slot.width, h: slot.height }
    const heldTo = Math.min(max, slotAt + hold)
    const stops: Stop[] = [
      lensStop,
      terminalStop,
      tileStop,
      { at: slotAt, box: slotBox },
      { at: heldTo, box: slotBox },
      { at: max, box: { ...slotBox, y: slotBox.y - (max - heldTo) } }
    ]

    const offset = (at: number) => at / max
    const lensOut = Math.min(lensStop.box.y + lensStop.box.h, terminalStop.at)
    for (const animation of running) animation.cancel()
    const options: KeyframeAnimationOptions = { timeline, fill: 'both' }
    running = [
      ...moving.map(part =>
        part.el.animate(
          stops.map(stop => ({ offset: offset(stop.at), transform: part.draw(stop.box) })),
          options
        )
      ),
      // The frame lifts off the lens: it fades in while the lens leaves the window.
      frame.animate(
        [
          { offset: 0, opacity: 0 },
          { offset: offset(lensOut), opacity: 1 }
        ],
        options
      ),
      // The corners' state layer: out at the terminal, in at the tile, out again at the slot.
      ...layers.map(layer =>
        layer.animate(
          [
            { offset: offset(terminalStop.at), opacity: 0 },
            { offset: offset(tileStop.at), opacity: 1 },
            { offset: offset(slotAt), opacity: 0 }
          ],
          options
        )
      )
    ]

    // The dock: where the rail's ghost stands in its line, and how far the slot is from it (both ride the pin).
    const ghost = railGhost.getBoundingClientRect()
    const lineBox = line.getBoundingClientRect()
    const vars: Record<string, number> = {
      '--dock-x': ghost.left - lineBox.left,
      '--dock-y': ghost.top - lineBox.top,
      '--dock-w': ghost.width,
      '--dock-h': ghost.height,
      '--dock-from-x': slot.left - ghost.left,
      '--dock-from-y': slot.top - ghost.top,
      '--dock-from-w': slot.width - ghost.width,
      '--dock-from-h': slot.height - ghost.height
    }
    for (const [name, value] of Object.entries(vars)) dock.style.setProperty(name, px(value))
    past = isPast()
    show()
  }
  function standDown(): void {
    for (const animation of running) animation.cancel()
    running = []
    delete root.dataset['journey']
  }

  const show = () => {
    root.dataset['journey'] = past ? 'docked' : 'on'
  }
  const resized = new ResizeObserver(draw)
  // Past the slot: a section after the ghost's, or the footer, is in the window. Each is watched, not one edge, because
  // a jump (a link, Home or End) carries an element from below the window to above it with no report between.
  const after = [...document.querySelectorAll('#ghost ~ section, footer')]
  if (after.length === 0) throw new Error('the journey docks once what follows the ghost section comes in, and nothing does')
  const seen = new Set<Element>()
  // Pinned, it docks once the pin lets go, its foot past the window's top: in a window taller than the pinned block, what
  // follows comes in while the stills still pin (task 15 minor 6). Read here, where the layout is already done.
  const isPast = () => (pinned ? foot.getBoundingClientRect().top <= 0 : seen.size > 0)
  const docking = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.target === foot) continue
      if (entry.isIntersecting) seen.add(entry.target)
      else seen.delete(entry.target)
    }
    past = isPast()
    if (running.length > 0) show()
  })
  const sync = () => {
    if (wanted.matches) {
      // The body's box changes with the layout; the frame's (fixed, inset 0) with the window, whose height alone moves
      // every stop.
      resized.observe(document.body)
      resized.observe(frame)
      for (const el of [foot, ...after]) docking.observe(el)
      return
    }
    seen.clear()
    resized.disconnect()
    docking.disconnect()
    standDown()
  }
  wanted.addEventListener('change', sync)
  sync()
}

/** Whether this browser runs scroll timelines (from CSS and from script). */
export const journeyRuns = (): boolean => CSS.supports('animation-timeline', 'view()') && typeof ScrollTimeline === 'function'
