// Common section behaviour (design inventory, items 8, 33 and 40), for every section under `root` but the hero (#top):
// - Section enters: each section is marked to enter and its children numbered (--i) for the 40 ms stagger; the CSS
//   hides only under no-preference, so without JavaScript or under reduced motion everything shows at once. The first
//   time a section is in view it takes data-entered, once.
// - The heading echo's gate: data-in-view while the section is on screen, so a loop runs only then (HANDOFF 10.3).
// - The title-block label decode on enter: an aria-hidden clone resolves over the real text in five frames; the real
//   text only turns transparent, so a screen reader reads it once and unchanged (HANDOFF section 17).
import { decodeLabel } from '../nav/label-decode'

export function wireSections(root: ParentNode): void {
  const sections = [...root.querySelectorAll<HTMLElement>('main section')].filter(section => section.id !== 'top')
  for (const section of sections) {
    section.toggleAttribute('data-enter', true)
    // Only what draws counts in the stagger: a piece's script or style element is not content.
    ;[...section.children]
      .filter(child => !(child instanceof HTMLScriptElement || child instanceof HTMLStyleElement))
      .forEach((child, i) => {
        if (child instanceof HTMLElement) child.style.setProperty('--i', String(i))
      })
  }
  const observer = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (!(target instanceof HTMLElement)) throw new Error('a section observer watched a non-element')
      target.toggleAttribute('data-in-view', isIntersecting)
      if (!isIntersecting || target.hasAttribute('data-entered')) continue
      target.toggleAttribute('data-entered', true)
      const label = target.querySelector<HTMLElement>('[data-title-block] [data-label]')
      if (label) void decodeOver(label)
    }
  })
  for (const section of sections) observer.observe(section)
}

async function decodeOver(label: HTMLElement): Promise<void> {
  const clone = document.createElement('span')
  clone.setAttribute('aria-hidden', 'true')
  clone.toggleAttribute('data-decode-clone', true)
  clone.textContent = label.textContent
  label.toggleAttribute('data-decoding', true)
  label.append(clone)
  await decodeLabel(clone, 5)
  clone.remove()
  label.toggleAttribute('data-decoding', false)
}
