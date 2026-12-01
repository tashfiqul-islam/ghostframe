// The meters boot (GLOSSARY: meters boot; HANDOFF 7.3; Motion "after a copy in Install"): after any copy in the install
// section, each meter in its status line draws its lit run in again, left to right, one segment (--cell-w) each
// --meters-boot. Transform only: the lit run slides in from its meter's left edge in whole segments, so each step shows
// one more segment on the segment grid, and the meter clips it (Install.astro). Under reduced motion the meters stay
// filled.
import { milliseconds } from './copy-button'

export function wireMetersBoot(section: HTMLElement): void {
  const meters = [...section.querySelectorAll<HTMLElement>('[data-meters-boot] [role="meter"]')]
  if (meters.length === 0) throw new Error('the install section has no meters in its [data-meters-boot]')
  const tokens = getComputedStyle(document.documentElement)
  const segment = milliseconds(tokens.getPropertyValue('--meters-boot'), '--meters-boot')
  const cell = parseFloat(tokens.getPropertyValue('--cell-w'))
  if (!(cell > 0)) throw new Error('tokens.css declares no --cell-w')
  const still = matchMedia('(prefers-reduced-motion: reduce)')
  const running = new Map<HTMLElement, Animation>()
  // copy-button.ts says `copied` on a command block once the clipboard holds its command; a refused copy says nothing.
  section.addEventListener('copied', () => {
    if (still.matches) return
    for (const meter of meters) {
      running.get(meter)?.cancel()
      // Hidden (the 390 layout draws no meters' line), a meter has no lit run to draw.
      const segments = Math.ceil(parseFloat(getComputedStyle(meter, '::before').width) / cell)
      if (!(segments > 0)) continue
      const from = { transform: `translateX(${String(-segments * cell)}px)` }
      running.set(
        meter,
        meter.animate([from, { transform: 'none' }], { pseudoElement: '::before', duration: segments * segment, easing: `steps(${String(segments)})` })
      )
    }
  })
}
