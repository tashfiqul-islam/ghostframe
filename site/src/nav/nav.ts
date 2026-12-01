// The nav frame (HANDOFF section 17): one element that slides to the link under the pointer in 240 ms (a CSS
// transition, so it retargets), jumps with no transition to a link focused from the keyboard, and returns to the
// current link when the pointer leaves, or hides when there is none. Without JavaScript, CSS rests it on the current
// link (Nav.astro, data-rest).
import { decodeLabel } from './label-decode'
import { afterFirstFrame } from '../page/first-frame'

/** Sent to a nav when another script changes which of its links is current (the docked bar's section tracking). */
export const CURRENT_CHANGED = 'nav-current-changed'

export function wireNav(nav: HTMLElement): void {
  const track = nav.querySelector<HTMLElement>('[data-nav-track]')
  const frame = track?.querySelector<HTMLElement>('[data-nav-frame]')
  if (!track || !frame) throw new Error('a nav needs a [data-nav-track] holding a [data-nav-frame]')
  const current = () => track.querySelector<HTMLAnchorElement>('a[aria-current]')
  let hot = false
  // The label decode answers a fine pointer only (HANDOFF section 17); a touch never decodes a nav label.
  const fine = matchMedia('(hover: hover) and (pointer: fine)')
  const moveTo = (link: HTMLAnchorElement | null, jump = false) => {
    if (!link) {
      frame.style.opacity = '0'
      return
    }
    frame.style.transitionDuration = jump ? '0ms' : ''
    frame.style.opacity = '1'
    frame.style.width = `${link.offsetWidth}px`
    frame.style.transform = `translateX(${link.offsetLeft}px)`
  }
  for (const link of track.querySelectorAll<HTMLAnchorElement>('a[data-nav-link]')) {
    const label = link.querySelector<HTMLElement>('[data-label]')
    if (!label) throw new Error('a nav link needs a [data-label]')
    link.addEventListener('pointerenter', () => {
      hot = true
      moveTo(link)
      if (fine.matches) void decodeLabel(label, 4)
    })
    link.addEventListener('focus', () => moveTo(link, true))
    link.addEventListener('blur', () => moveTo(current(), true))
  }
  track.addEventListener('pointerleave', () => {
    hot = false
    moveTo(current())
  })
  nav.addEventListener(CURRENT_CHANGED, () => {
    if (!hot) moveTo(current())
  })
  // data-rest has the frame on the current link until then; measuring the link before the first frame would run the
  // page's whole first layout inside this script (first-frame.e2e.ts).
  // A pointer or focus that reached a link sooner already placed the frame there, and keeps it.
  afterFirstFrame(() => {
    if (!hot && !track.contains(document.activeElement)) moveTo(current(), true)
  })
}
