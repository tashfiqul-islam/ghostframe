// The tooltip (Components "version chip · tooltip"; handoff-vs-export row 32): over any element matching its `for`, on
// a fine pointer's hover only, 6 px above it and centred. It stays while the pointer moves onto it and closes when the
// pointer leaves both, on Esc (WCAG 1.4.13) and on scroll. A touch, a pen or a coarse pointer never shows it. It is a
// manual popover, so it draws in the top layer, clear of any section's transform or clip.
export function wireTooltip(tip: HTMLElement, selector: string): void {
  const fine = matchMedia('(hover: hover) and (pointer: fine)')
  let at: Element | null = null
  const hide = () => {
    at = null
    if (tip.matches(':popover-open')) tip.hidePopover()
  }
  document.addEventListener('pointerover', event => {
    if (event.pointerType !== 'mouse' || !fine.matches || !(event.target instanceof Element)) return
    const target = event.target.closest(selector)
    if (!target || target === at) return
    const box = target.getBoundingClientRect()
    tip.style.setProperty('--x', `${String(box.left + box.width / 2)}px`)
    tip.style.setProperty('--y', `${String(box.top)}px`)
    at = target
    if (!tip.matches(':popover-open')) tip.showPopover()
  })
  document.addEventListener('pointerout', event => {
    const to = event.relatedTarget instanceof Node ? event.relatedTarget : null
    if (at && !(to && (at.contains(to) || tip.contains(to)))) hide()
  })
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') hide()
  })
  addEventListener('scroll', hide, { passive: true })
}
