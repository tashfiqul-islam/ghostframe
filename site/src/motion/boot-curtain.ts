// The boot curtain's script (HANDOFF 10.1): the curtain plays and ends in CSS (BootCurtain.astro); this removes it. The
// first key, click, wheel or touch ends it at once and still does its job (capture, passive, never prevented); else it
// leaves when its last animation, boot-gone, ends at 2400 ms. No layout read and no style read, in any task.

const ENDS = ['keydown', 'pointerdown', 'wheel', 'touchstart'] as const

export function wireBootCurtain(curtain: HTMLElement): void {
  if (!('boot' in document.documentElement.dataset)) return
  const end = () => {
    curtain.remove()
    for (const type of ENDS) removeEventListener(type, end, { capture: true })
  }
  for (const type of ENDS) addEventListener(type, end, { capture: true, passive: true })
  // The curtain's own boot-gone, not a part's that bubbles up (the frame's hold uses it too).
  curtain.addEventListener('animationend', event => {
    if (event.target === curtain && event.animationName.endsWith('boot-gone')) end()
  })
}
