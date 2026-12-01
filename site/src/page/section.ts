// Common section behaviour (design inventory, items 8, 33 and 40), for every section under `root` but the hero (#top):
// - Section enters: the CSS (src/pages/index.astro) holds every section but the hero waiting from the first paint,
//   only where the head script marked <html> data-js and only under no-preference, so without JavaScript or under
//   reduced motion everything shows at once. This numbers each section's children (--i) for the 40 ms stagger. The
//   first time a section is in view it takes data-entered="view" and its content rises in, once; focus arriving from
//   the keyboard first takes data-entered="focus", which shows it at once: nothing animates on a keyboard action.
// - The heading echo's gate: data-in-view while the section is on screen, so a loop runs only then (HANDOFF 10.3).
// - The title-block label decode on enter: an aria-hidden clone resolves over the real text in five frames; the real
//   text only turns transparent, so a screen reader reads it once and unchanged (HANDOFF section 17).
import { canDecode, decodeLabel } from '../nav/label-decode'

export function wireSections(root: ParentNode): void {
  const sections = [...root.querySelectorAll<HTMLElement>('main section')].filter(section => section.id !== 'top')
  for (const section of sections) {
    // Only what draws counts in the stagger: a piece's script or style element is not content.
    ;[...section.children]
      .filter(child => !(child instanceof HTMLScriptElement || child instanceof HTMLStyleElement))
      .forEach((child, i) => {
        if (child instanceof HTMLElement) child.style.setProperty('--i', String(i))
      })
    section.addEventListener('focusin', () => {
      if (!section.hasAttribute('data-entered')) section.dataset['entered'] = 'focus'
    })
  }
  // Armed: index.astro's fail-safe stands down. If it already showed the sections (the module came that late, after
  // the first paint), they stay shown rather than hide again.
  const html = document.documentElement
  const late =
    html.hasAttribute('data-painted') &&
    document.getAnimations().some(a => a instanceof CSSAnimation && a.animationName === 'sections-fail-safe' && a.playState === 'finished')
  if (late) for (const section of sections) section.dataset['entered'] ??= 'focus'
  html.dataset['sections'] = 'armed'
  const observer = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (!(target instanceof HTMLElement)) throw new Error('a section observer watched a non-element')
      target.toggleAttribute('data-in-view', isIntersecting)
      if (!isIntersecting || target.hasAttribute('data-entered')) continue
      target.dataset['entered'] = 'view'
      const label = target.querySelector<HTMLElement>('[data-title-block] [data-label]')
      if (label && canDecode()) void decodeOver(label)
    }
  })
  for (const section of sections) observer.observe(section)
}

async function decodeOver(label: HTMLElement): Promise<void> {
  const clone = document.createElement('span')
  clone.setAttribute('aria-hidden', 'true')
  clone.toggleAttribute('data-decode-clone', true)
  // A label with a 390 form (Words: one form per width) decodes the form on screen, or its first form where none is.
  const forms = [...label.children]
  clone.textContent = (forms.find(form => form.checkVisibility()) ?? forms[0] ?? label).textContent
  label.toggleAttribute('data-decoding', true)
  label.append(clone)
  await decodeLabel(clone, 5)
  clone.remove()
  label.toggleAttribute('data-decoding', false)
}
