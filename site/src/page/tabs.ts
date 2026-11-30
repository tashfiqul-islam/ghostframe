// Tabs (WAI-ARIA tabs pattern, automatic activation): a roving tabindex, the arrows (wrapping) and Home and End move
// the selection with the focus, and a tab's `aria-controls` panel shows alone. With `param`, the selected tab's
// `data-tab` is mirrored in `?<param>=` with replaceState and read on load (HANDOFF 7.1: `?pane=files`); an unknown
// value keeps the tab the markup selected. `onSelect` hears what the visitor selects, with whether a pointer did it.
// Returns `select`, for a caller that moves the selection itself: it neither moves the focus nor writes the URL.
interface Options {
  param?: string
  onSelect?: (index: number, byPointer: boolean) => void
}

const keys: Record<string, (i: number, n: number) => number> = {
  ArrowRight: (i, n) => (i + 1) % n,
  ArrowLeft: (i, n) => (i - 1 + n) % n,
  Home: () => 0,
  End: (_, n) => n - 1
}

export function wireTabs(root: HTMLElement, { param, onSelect }: Options = {}): (index: number) => void {
  const tabs = [...root.querySelectorAll<HTMLElement>('[role="tab"]')]
  if (tabs.length === 0) throw new Error('a tab list without tabs')
  const select = (index: number) =>
    tabs.forEach((tab, i) => {
      tab.setAttribute('aria-selected', String(i === index))
      tab.tabIndex = i === index ? 0 : -1
      const id = tab.getAttribute('aria-controls')
      if (id === null) return
      const panel = document.getElementById(id)
      if (!panel) throw new Error(`a tab controls #${id}, which is not on the page`)
      panel.hidden = i !== index
    })
  const choose = (index: number, byPointer: boolean) => {
    select(index)
    if (param) {
      const url = new URL(location.href)
      const value = tabs[index]!.dataset['tab']
      if (value === undefined) throw new Error(`a tab mirrored in ?${param}= has no data-tab`)
      url.searchParams.set(param, value)
      history.replaceState(history.state, '', url)
    }
    onSelect?.(index, byPointer)
  }
  const from = param ? new URLSearchParams(location.search).get(param) : null
  const asked = tabs.findIndex(tab => from !== null && tab.dataset['tab'] === from)
  select(
    asked >= 0
      ? asked
      : Math.max(
          0,
          tabs.findIndex(tab => tab.getAttribute('aria-selected') === 'true')
        )
  )
  root.addEventListener('click', event => {
    const tab = event.target instanceof Element ? event.target.closest<HTMLElement>('[role="tab"]') : null
    const index = tab ? tabs.indexOf(tab) : -1
    // A keyboard's Enter or Space clicks with detail 0.
    if (index >= 0) choose(index, event.detail > 0)
  })
  root.addEventListener('keydown', event => {
    const move = keys[event.key]
    const at = event.target instanceof HTMLElement ? tabs.indexOf(event.target) : -1
    if (!move || at < 0) return
    event.preventDefault()
    const index = move(at, tabs.length)
    choose(index, false)
    tabs[index]!.focus()
  })
  return select
}
