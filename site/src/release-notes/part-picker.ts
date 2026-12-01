// The 390 part picker (GLOSSARY: part picker; plan ruling 11; design inventory row 47): a native <select> of the
// release's parts. Choosing one scrolls its heading into view, smoothly for a pointer, at once from the keyboard or
// under reduced motion (a keyboard action never animates); the part in view sets its value back, through the rail's
// observer.
import { watchParts } from './release-rail'

export function wirePartPicker(select: HTMLSelectElement): void {
  const values = [...select.options].map(o => o.value)
  const still = matchMedia('(prefers-reduced-motion: reduce)')
  let byKey = false
  select.addEventListener('keydown', () => (byKey = true))
  select.addEventListener('pointerdown', () => (byKey = false))
  select.addEventListener('change', () => {
    const part = document.getElementById(select.value.slice(1))
    if (!part) throw new Error(`the picker offers ${select.value}, which is not on the page`)
    ;(part.querySelector('h3') ?? part).scrollIntoView({ behavior: byKey || still.matches ? 'instant' : 'smooth' })
  })
  watchParts(values, index => {
    if (index >= 0) select.value = values[index]!
  })
}
