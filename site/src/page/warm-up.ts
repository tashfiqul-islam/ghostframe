// The warm-up: Chrome (Skia Graphite) compiles a GPU shader the first time it draws an effect, 20 to 120 ms each, and
// the frame waits for it. The footer's wordmark light (a six-stop radial gradient), its glow (a 30 px blur) and the
// docked bar's backdrop blur are first drawn far down the page, so a jump to the footer used to pay for all of them
// in one frame (about 260 ms at 4x CPU; tests/inp.e2e.ts). From `load` this draws the same effects in the window, at
// an opacity no pixel shows, for a few frames, then removes them; the shaders stay compiled for the page. It starts at
// `load`, not when idle: the compiles then overlap the first frames' own raster, and are done before anyone can
// reach the footer (an idle callback came as late as 1 s after load at 4x CPU, past the INP test's settle wait).
// shortcut: the docked bar's saturate(1.4) still compiles its own shader (about 53 ms) in the first frame that shows
// the bar, because the warm-up's copy of the backdrop did not trigger it; warm it too if that frame nears the budget.

// Frames the warm-up stays drawn: the compiles run in the GPU process and the frames wait for them, so a few frames
// cover them all.
const FRAMES = 10

export function wireWarmUp(root: ParentNode): void {
  const box = root.querySelector<HTMLElement>('[data-warm-up]')
  if (!box) throw new Error('the page has no [data-warm-up]')
  const start = () => {
    box.hidden = false
    let frames = 0
    const frame = () => (++frames < FRAMES ? requestAnimationFrame(frame) : box.remove())
    requestAnimationFrame(frame)
  }
  if (document.readyState === 'complete') start()
  else addEventListener('load', start, { once: true })
}
