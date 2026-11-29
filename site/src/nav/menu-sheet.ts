// The menu sheet (HANDOFF section 17): a native modal dialog, so focus stays inside, Esc closes it and the page under
// it is inert. The menu button is a link to the footer's link list (#site-menu), so it works without JavaScript; this
// script makes it a button that opens the sheet, and returns focus to it when the sheet closes.

export function wireMenuSheet(button: HTMLAnchorElement, dialog: HTMLDialogElement): void {
  const close = dialog.querySelector<HTMLButtonElement>('[data-menu-close]')
  if (!close) throw new Error('the menu sheet needs a [data-menu-close] button')
  if (!dialog.id) throw new Error('the menu sheet needs an id for aria-controls')
  button.setAttribute('role', 'button')
  button.setAttribute('aria-haspopup', 'dialog')
  button.setAttribute('aria-controls', dialog.id)
  button.setAttribute('aria-expanded', 'false')
  const open = (event: Event) => {
    event.preventDefault()
    dialog.showModal()
    button.setAttribute('aria-expanded', 'true')
  }
  button.addEventListener('click', open)
  // A link opens on Enter only; a button opens on Space too.
  button.addEventListener('keydown', event => {
    if (event.key === ' ') open(event)
  })
  close.addEventListener('click', () => dialog.close())
  // A modal dialog makes the page inert, but Tab past its last control leaves the document; wrap it inside.
  dialog.addEventListener('keydown', event => {
    if (event.key !== 'Tab') return
    const controls = [...dialog.querySelectorAll<HTMLElement>('a[href], button')]
    const first = controls[0]
    const last = controls.at(-1)
    if (!first || !last) throw new Error('the menu sheet has no controls')
    if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    } else if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    }
  })
  // A link to a section of this page scrolls under the sheet: close it so the section shows. Focus then returns to
  // the button without scrolling, so the page stays at the section the link went to.
  let followed = false
  dialog.addEventListener('click', event => {
    if (!(event.target instanceof Element && event.target.closest('a'))) return
    followed = true
    dialog.close()
  })
  dialog.addEventListener('close', () => {
    button.setAttribute('aria-expanded', 'false')
    button.focus({ preventScroll: followed })
    followed = false
  })
}
