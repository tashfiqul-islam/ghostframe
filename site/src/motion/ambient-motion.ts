// The ambient motion switch: `data-motion="off"` on <html> stops every element marked `data-ambient` (base.css). The
// choice is stored under `gf-motion` and read back by the head script (head.ts) before first paint. The button starts
// hidden, so without JavaScript it is not offered; when storage is blocked it still toggles for the visit.

const KEY = 'gf-motion'

export function wireAmbientMotion(button: HTMLButtonElement): void {
  const state = button.querySelector<HTMLElement>('[data-motion-state]')
  if (!state) throw new Error('the motion switch has no state label')
  const { on: onWord, off: offWord } = button.dataset
  if (onWord === undefined || offWord === undefined) throw new Error('the motion switch needs its data-on and data-off words')
  const root = document.documentElement
  const show = () => {
    const on = root.dataset['motion'] !== 'off'
    button.setAttribute('aria-pressed', String(on))
    state.textContent = on ? onWord : offWord
  }
  button.addEventListener('click', () => {
    const turnOff = root.dataset['motion'] !== 'off'
    if (turnOff) root.dataset['motion'] = 'off'
    else delete root.dataset['motion']
    try {
      if (turnOff) localStorage.setItem(KEY, 'off')
      else localStorage.removeItem(KEY)
    } catch {
      // Storage is blocked: the choice lasts for this visit only.
    }
    show()
  })
  show()
  button.hidden = false
}
