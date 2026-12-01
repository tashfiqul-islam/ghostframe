// The rail marker (GLOSSARY: rail marker; HANDOFF 16, step 4): as a part of the release crosses the band 20% to 30%
// down the window, its rail link becomes aria-current="location" and the gold marker slides to it, one row per link
// still shown: data-row, the --rail-row token the build hands over. ReleaseRail.astro holds the 380 ms --ease-weight
// transition, none under reduced motion. An IntersectionObserver drives it, never a scroll handler, so scrolling reads
// no layout.
import { afterFirstFrame } from '../page/first-frame'

/**
 * Calls `onPart` with the index into `hrefs` (each `#<id>`) of the last part in the band, or -1 when none is. A part
 * filtered away is hidden and leaves the band. Starts after the first frame, as the observer's first callback would join its
 * work.
 */
export function watchParts(hrefs: string[], onPart: (index: number) => void): void {
  const targets = hrefs.map(href => {
    const target = document.getElementById(href.slice(1))
    if (!target) throw new Error(`a rail links ${href}, which is not on the page`)
    return target
  })
  afterFirstFrame(() => {
    const inBand = new Set<Element>()
    const observer = new IntersectionObserver(
      entries => {
        for (const e of entries) {
          if (e.isIntersecting) inBand.add(e.target)
          else inBand.delete(e.target)
        }
        onPart(targets.findLastIndex(t => inBand.has(t)))
      },
      { rootMargin: '-20% 0px -70% 0px' }
    )
    for (const target of targets) observer.observe(target)
  })
}

export function wireReleaseRail(rail: HTMLElement): void {
  const marker = rail.querySelector<HTMLElement>('[data-rail-marker]')
  const links = [...rail.querySelectorAll<HTMLAnchorElement>('a[data-part]')]
  if (!marker || links.length === 0) throw new Error('a release rail needs a [data-rail-marker] and its part links')
  const step = Number(rail.dataset['row'])
  if (!(step > 0)) throw new Error('a release rail needs its row height in data-row')
  watchParts(
    links.map(a => a.hash),
    index => {
      // Between parts the last one stays current; a part the filters hid does not.
      if (index < 0) {
        for (const a of links) if (a.hidden) a.removeAttribute('aria-current')
        return
      }
      links.forEach((a, i) => (i === index ? a.setAttribute('aria-current', 'location') : a.removeAttribute('aria-current')))
      const row = links.filter(a => !a.hidden).indexOf(links[index]!)
      marker.style.transform = `translateY(${row * step}px)`
    }
  )
}
