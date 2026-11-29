// The footer light (HANDOFF section 8): two radial lights follow the pointer by `transform`, eased by the CSS transition
// (--light, --ease-out), so a new move retargets one in flight. Footer.astro parks each at the Footer artboard's
// position with left and top, and sizes it 720 or 1040 px times k = width / 1440 (capped at 1) in CSS, so the parked
// light needs no script; this moves each light's centre from its parked point to the pointer. It parks again, and
// stays parked, under reduced motion. On touch nothing moves before the first touch; then pointermove follows it.

export function wireFooterLight(footer: HTMLElement): void {
  const lights = [...footer.querySelectorAll<HTMLElement>('[data-light]')]
  if (lights.length === 0) throw new Error('the footer has no [data-light]')
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const park = () => {
    for (const light of lights) light.style.transform = ''
  }
  footer.addEventListener('pointermove', event => {
    if (reduced.matches) return
    for (const light of lights) {
      const parent = light.offsetParent
      if (!(parent instanceof HTMLElement)) throw new Error('a footer light must sit in a positioned box')
      const box = parent.getBoundingClientRect()
      // offsetLeft and offsetTop ignore the transform: the parked centre, in the parent's coordinates.
      const x = event.clientX - box.left - (light.offsetLeft + light.offsetWidth / 2)
      const y = event.clientY - box.top - (light.offsetTop + light.offsetHeight / 2)
      light.style.transform = `translate(${x}px, ${y}px)`
    }
  })
  reduced.addEventListener('change', () => {
    if (reduced.matches) park()
  })
}
