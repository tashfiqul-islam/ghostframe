// A glyph field below the first viewport (the footer's hero copy, the ghost section's text still): its data and its
// painter load, and it paints, once `near` comes within half a viewport of view, so neither is first-load JavaScript.

export function paintFieldNear(canvas: HTMLCanvasElement, near: Element): void {
  const observer = new IntersectionObserver(
    entries => {
      if (!entries.some(entry => entry.isIntersecting)) return
      observer.disconnect()
      // A failed paint rejects unhandled, so the page raises it.
      void Promise.all([import('./glyph-field'), import('./field.json')]).then(([{ drawField }, { default: field }]) => drawField(field, [canvas]))
    },
    { rootMargin: '0px 0px 50% 0px' }
  )
  observer.observe(near)
}
