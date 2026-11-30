// The label decode (HANDOFF section 17): a label's characters resolve left to right from a fixed glyph set, once, 30 ms
// a frame. It changes only the shown text: a nav link keeps its fixed aria-label, so its name never changes. The
// pointer gate is the caller's (nav.ts: fine pointers only; a section label decodes on any pointer). Never under reduced
// motion or with ambient motion off. The promise settles once the label shows its text again, at once when the decode
// does not run; a decode restarted midway settles only the new promise.

const FRAME_MS = 30
const finals = new WeakMap<HTMLElement, string>()
const timers = new WeakMap<HTMLElement, number>()

/** False under reduced motion or with ambient motion off: then no label decodes. */
export function canDecode(): boolean {
  return !matchMedia('(prefers-reduced-motion: reduce)').matches && document.documentElement.dataset['motion'] !== 'off'
}

export function decodeLabel(el: HTMLElement, frames: 4 | 5, glyphs = '/\\|-_=+x#'): Promise<void> {
  if (!canDecode()) return Promise.resolve()
  // A decode restarted midway resolves to the label, never to the scrambled text it was showing.
  const text = finals.get(el) ?? el.textContent
  if (text === null) throw new Error('a decoded label must be an element with text')
  finals.set(el, text)
  clearInterval(timers.get(el))
  let frame = 0
  const { promise, resolve } = Promise.withResolvers<void>()
  const timer = window.setInterval(() => {
    frame++
    if (frame >= frames) {
      clearInterval(timer)
      el.textContent = text
      resolve()
      return
    }
    const kept = Math.ceil((text.length * frame) / frames)
    let shown = text.slice(0, kept)
    for (let i = kept; i < text.length; i++) shown += text.charAt(i) === ' ' ? ' ' : glyphs.charAt((i * 7 + frame * 3) % glyphs.length)
    el.textContent = shown
  }, FRAME_MS)
  timers.set(el, timer)
  return promise
}
