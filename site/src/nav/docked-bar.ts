// The docked bar (HANDOFF section 17): shown once a 96 px sentinel at the top of the page leaves the window (an
// IntersectionObserver, not a scroll listener), inert until then. Its readout is the row under the top of the window,
// floor(scrollY / 16), and the page's total rows; its progress line is the scroll by scaleX. Both are written once a
// frame from a passive scroll listener that reads only scrollY. Its nav frame tracks the section in the middle of the
// window.
import { CURRENT_CHANGED } from './nav'

// The link each section belongs to, by section id.
const TRACKED: Record<string, string> = {
  anatomy: 'cockpit',
  demo: 'cockpit',
  cockpit: 'cockpit',
  'status-line': 'status-line',
  ghost: 'status-line',
  install: 'install',
  compatibility: 'install'
}

const digits = (n: number) => String(n).padStart(4, '0')

export function wireDockedBar(bar: HTMLElement, sentinel: HTMLElement): void {
  const nav = bar.querySelector<HTMLElement>('[data-nav]')
  const row = bar.querySelector<HTMLElement>('[data-row]')
  const rows = bar.querySelector<HTMLElement>('[data-rows]')
  const line = bar.querySelector<HTMLElement>('[data-progress-line]')
  if (!nav || !row || !rows || !line) throw new Error('a docked bar needs a [data-nav], a [data-row], a [data-rows] and a [data-progress-line]')
  const cell = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--cell-h'))
  if (!(cell > 0)) throw new Error('tokens.css declares no --cell-h')

  new IntersectionObserver(([entry]) => {
    if (!entry) throw new Error('the sentinel observer called back with no entry')
    const shown = !entry.isIntersecting
    bar.toggleAttribute('data-shown', shown)
    bar.inert = !shown
  }).observe(sentinel)

  let max = 0
  let tick = 0
  const draw = () => {
    tick = 0
    const y = scrollY
    row.textContent = digits(Math.floor(y / cell))
    line.style.transform = `scaleX(${max > 0 ? Math.min(1, y / max).toFixed(4) : 0})`
  }
  // The page's height is read here, when it changes, so the scroll listener reads only scrollY.
  const measure = () => {
    const height = document.documentElement.scrollHeight
    max = height - innerHeight
    rows.textContent = digits(Math.floor(height / cell))
    draw()
  }
  addEventListener(
    'scroll',
    () => {
      tick ||= requestAnimationFrame(draw)
    },
    { passive: true }
  )
  addEventListener('resize', measure)
  new ResizeObserver(measure).observe(document.body)

  const links = [...nav.querySelectorAll<HTMLAnchorElement>('a[data-nav-link]')]
  const inView = new Set<Element>()
  const tracker = new IntersectionObserver(
    entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) inView.add(entry.target)
        else inView.delete(entry.target)
      }
      // The uppermost section in the band, by document order, whichever way the page scrolled.
      const section = [...inView].toSorted((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))[0]
      const key = section ? TRACKED[section.id] : undefined
      for (const link of links) {
        if (link.getAttribute('aria-current') === 'page') continue
        if (link.dataset['key'] === key) link.setAttribute('aria-current', 'location')
        else link.removeAttribute('aria-current')
      }
      nav.dispatchEvent(new Event(CURRENT_CHANGED))
    },
    { rootMargin: '-45% 0px -50% 0px' }
  )
  for (const section of document.querySelectorAll('main section')) tracker.observe(section)
}
