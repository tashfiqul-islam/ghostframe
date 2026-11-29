// The label decode (HANDOFF section 17): a label's characters resolve left to right from a fixed glyph set, once, 30 ms
// a frame. It changes only the shown text: a nav link keeps its fixed aria-label, so its name never changes. Fine
// pointers only; never under reduced motion or with ambient motion off.

const FRAME_MS = 30
const finals = new WeakMap<HTMLElement, string>()
const timers = new WeakMap<HTMLElement, number>()

export function decodeLabel(el: HTMLElement, frames: 4 | 5, glyphs = '/\\|-_=+x#'): void {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset['motion'] === 'off') return
  // A decode restarted midway resolves to the label, never to the scrambled text it was showing.
  const text = finals.get(el) ?? el.textContent
  if (text === null) throw new Error('a decoded label must be an element with text')
  finals.set(el, text)
  clearInterval(timers.get(el))
  let frame = 0
  const timer = window.setInterval(() => {
    frame++
    if (frame >= frames) {
      clearInterval(timer)
      el.textContent = text
      return
    }
    const kept = Math.ceil((text.length * frame) / frames)
    let shown = text.slice(0, kept)
    for (let i = kept; i < text.length; i++) shown += text.charAt(i) === ' ' ? ' ' : glyphs.charAt((i * 7 + frame * 3) % glyphs.length)
    el.textContent = shown
  }, FRAME_MS)
  timers.set(el, timer)
}
