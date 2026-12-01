// The boot curtain's script (HANDOFF 10.1): the curtain plays and ends in CSS (BootCurtain.astro); this removes it. The
// first key, click, wheel or touch ends it at once and still does its job (capture, passive, never prevented); else it
// leaves when its last animation, boot-gone, ends at 2400 ms or is cancelled. It reads no layout and no style, in any
// task.

const ENDS = ['keydown', 'pointerdown', 'wheel', 'touchstart'] as const

export function wireBootCurtain(curtain: HTMLElement): void {
  if (!('boot' in document.documentElement.dataset)) return
  const end = () => {
    curtain.remove()
    for (const type of ENDS) removeEventListener(type, end, { capture: true })
  }
  for (const type of ENDS) addEventListener(type, end, { capture: true, passive: true })
  // The curtain's own boot-gone, never a same-named animation bubbling up from a part. Cancelled, it ends the curtain
  // for good: a window narrowed past --bp-narrow hides the curtain and cancels its animations, and widened again it
  // would replay them from the start.
  const gone = (event: AnimationEvent) => {
    if (event.target === curtain && event.animationName.endsWith('boot-gone')) end()
  }
  curtain.addEventListener('animationend', gone)
  curtain.addEventListener('animationcancel', gone)
}
