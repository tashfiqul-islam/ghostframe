// The release filters (GLOSSARY: filter chip; plan rulings 8 and 9; design inventory row 43). A chip shows its group
// alone, in every release, and hides the other groups and their rail links and picker options; the highlights and the
// rest stay. The choice is mirrored as ?show=<group> with replaceState; an unknown or empty value shows ALL. Filtering
// to Internal opens it. Nothing animates. The f key focuses the first chip, unless focus is in a field or a modifier
// is held, and only where the control beside the hint shows; that control turns the key off, remembered in localStorage
// when storage allows (WCAG 2.1.4).

const PARAM = 'show'
const ALL = 'all'
const KEY = 'gf-filter-key'

export function wireReleaseFilters(root: HTMLElement): void {
  const chips = [...root.querySelectorAll<HTMLButtonElement>('button[data-filter]')]
  const keyControl = root.querySelector<HTMLButtonElement>('[data-filter-key]')
  if (chips.length === 0 || !keyControl) throw new Error('a filter bar needs its chips and a [data-filter-key] control')
  const filters = chips.map(chip => chip.dataset['filter']!)
  const groups = new Set(filters.filter(f => f !== ALL))

  const show = (filter: string) => {
    chips.forEach((chip, i) => chip.setAttribute('aria-pressed', String(filters[i] === filter)))
    const hide = (key: string) => filter !== ALL && key !== filter
    for (const section of document.querySelectorAll<HTMLElement>('section[data-group]')) {
      const key = section.dataset['group']!
      section.hidden = hide(key)
      if (key === filter) section.querySelector('details')?.setAttribute('open', '')
    }
    for (const part of document.querySelectorAll<HTMLElement>('[data-release-rail] [data-part]')) {
      const key = part.dataset['part']!
      if (!groups.has(key)) continue
      part.hidden = hide(key)
      // Some native pickers list a hidden option anyway; a disabled one cannot be chosen.
      if (part instanceof HTMLOptionElement) part.disabled = part.hidden
    }
  }
  const asked = new URLSearchParams(location.search).get(PARAM)?.toLowerCase() ?? ALL
  show(filters.includes(asked) ? asked : ALL)

  root.addEventListener('click', event => {
    const chip = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('button[data-filter]') : null
    if (!chip) return
    const filter = chip.dataset['filter']!
    show(filter)
    const url = new URL(location.href)
    if (filter === ALL) url.searchParams.delete(PARAM)
    else url.searchParams.set(PARAM, filter)
    history.replaceState(history.state, '', url)
  })

  let keyOn = true
  try {
    keyOn = localStorage.getItem(KEY) !== 'off'
  } catch {
    // Storage is blocked: the key starts on, and the control works for this visit only.
  }
  const showKey = () => keyControl.setAttribute('aria-pressed', String(keyOn))
  showKey()
  keyControl.addEventListener('click', () => {
    keyOn = !keyOn
    showKey()
    try {
      if (keyOn) localStorage.removeItem(KEY)
      else localStorage.setItem(KEY, 'off')
    } catch {
      // Storage is blocked: the choice lasts for this visit only.
    }
  })
  document.addEventListener('keydown', event => {
    if (!keyOn || event.key !== 'f' || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.defaultPrevented) return
    // The key answers only where its hint and off control show: below 1024 px they are hidden (WCAG 2.1.4).
    if (!keyControl.checkVisibility()) return
    const at = event.target
    if (at instanceof HTMLElement && (at.isContentEditable || at.matches('input, textarea, select'))) return
    event.preventDefault()
    chips[0]!.focus()
  })
}
