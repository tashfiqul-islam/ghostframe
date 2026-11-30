// The footer's behaviour: the footer light follows the pointer, and the glyph field of the small hero copy loads and
// paints once the footer nears view, so neither its data nor its painter is first-load JavaScript.
import { wireFooterLight } from './footer-light'

export function wireFooter(footer: HTMLElement): void {
  wireFooterLight(footer)
  const canvas = footer.querySelector<HTMLCanvasElement>('canvas[data-field]')
  if (!canvas) throw new Error('the footer has no canvas[data-field] for its glyph field')
  const near = new IntersectionObserver(
    entries => {
      if (!entries.some(entry => entry.isIntersecting)) return
      near.disconnect()
      // A failed paint rejects unhandled, so the page raises it.
      void Promise.all([import('../mascot/glyph-field'), import('../mascot/field.json')]).then(([{ drawField }, { default: field }]) =>
        drawField(field, [canvas])
      )
    },
    { rootMargin: '0px 0px 50% 0px' }
  )
  near.observe(footer)
}
