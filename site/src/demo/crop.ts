// The demo's 390 crop (HANDOFF 7.1; Page-390-a). It is a tab stop only while it scrolls: at 1440 nothing in it does.
// With the view switch armed, a swipe across the crop moves the switch and the pager ("1 of 2 · swipe") with it, and a
// tap on the switch scrolls the crop to the conversation or the pane. The pager's text is words.ts's `demo.swipe`,
// which Demo.astro writes into its `data-swipe`.
import { wireTabs } from '../page/tabs'

export function wireCrop(crop: HTMLElement, views?: { list: HTMLElement; pager: HTMLElement }): void {
  new ResizeObserver(() => {
    if (crop.scrollWidth > crop.clientWidth) crop.tabIndex = 0
    else crop.removeAttribute('tabindex')
  }).observe(crop)
  if (!views) return
  const { list, pager } = views
  const pane = crop.querySelector<HTMLElement>('[data-pane]')
  const label = pager.querySelector('span')
  const swipe = pager.dataset['swipe']
  if (!pane || !label || swipe === undefined) throw new Error('the crop has no pane, or its pager no label or data-swipe')
  const show = (index: number) => {
    select(index)
    pager.querySelectorAll('i').forEach((dot, i) => dot.classList.toggle('on', i === index))
    label.textContent = swipe.replace('{at}', String(index + 1)).replace('{of}', '2')
  }
  const select = wireTabs(list, {
    onSelect: index => {
      // At once: a smooth scroll would pass the midpoint and flip the switch back on its way.
      crop.scrollLeft = index === 0 ? 0 : pane.offsetLeft
      show(index)
    }
  })
  crop.addEventListener('scroll', () => show(crop.scrollLeft * 2 >= pane.offsetLeft ? 1 : 0), { passive: true })
}
