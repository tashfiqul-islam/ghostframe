// The footer's behaviour: the footer light follows the pointer, and the glyph field of the small hero copy loads and
// paints once the footer nears view, so neither its data nor its painter is first-load JavaScript.
import { wireFooterLight } from './footer-light'

export function wireFooter(footer: HTMLElement): void {
  wireFooterLight(footer)
  const near = new IntersectionObserver(
    entries => {
      if (!entries.some(entry => entry.isIntersecting)) return
      near.disconnect()
      void Promise.all([import('../mascot/glyph-field'), import('../mascot/field.json')]).then(([{ drawField }, { default: field }]) => drawField(field))
    },
    { rootMargin: '0px 0px 50% 0px' }
  )
  near.observe(footer)
}
