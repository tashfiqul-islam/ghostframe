// The FAQ's disclosures (HANDOFF 7.4): native <details>, so the browser opens and closes them and the keyboard works as
// it does everywhere. A pointer open marks its answer data-rise, which fades it in and lifts it 4 px; a keyboard open
// (Enter or Space, a click with no pointer count) marks nothing, so nothing animates on a keyboard action.

export function wireFaq(root: ParentNode): void {
  for (const details of root.querySelectorAll('details')) {
    const summary = details.querySelector('summary')
    const answer = details.querySelector('[data-answer]')
    if (!summary || !answer) throw new Error('an FAQ <details> lacks its <summary> or [data-answer]')
    // The click comes before the browser toggles: a closed item is about to open.
    summary.addEventListener('click', event => {
      if (!details.open) answer.toggleAttribute('data-rise', event.detail > 0)
    })
    // Cleared on close, so the next pointer open starts the animation again.
    details.addEventListener('toggle', () => {
      if (!details.open) answer.removeAttribute('data-rise')
    })
  }
}
