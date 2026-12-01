// The copy button's three states: idle (COPY), copied (COPIED ✓, for 1.2 s), blocked (the clipboard refused, so the
// command is selected for the visitor to copy). One listener serves every command block on the page. The words are
// words.ts's `copy`, which CommandBlock.astro writes onto the button (its labels) and the status (what it says).
// A press while copied restarts the 1.2 s, so an earlier press never cuts the newer confirmation short.
const backToIdle = new WeakMap<HTMLButtonElement, number>()

export function wireCopyButtons(root: Document): void {
  // How long a confirmation stays: the --copied-hold token, in ms (ADR 0015: TypeScript reads tokens, never copies them).
  // Read at the first press, not at load: a computed style read while the module runs would force the page's first
  // layout inside script work (ADR 0033), and the listener is there from the start, so no press is lost.
  let hold: number | undefined
  root.addEventListener('click', event => {
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('[data-copy]') : null
    if (!button) return
    hold ??= milliseconds(getComputedStyle(root.documentElement).getPropertyValue('--copied-hold'), '--copied-hold')
    void copy(button, hold)
  })
}

/** The token `name`'s CSS time in ms: the build's minifier writes 1200ms as 1.2s, so both units are read. Anything else is an error. */
export function milliseconds(time: string, name: string): number {
  const match = /^(\d*\.?\d+)(ms|s)$/.exec(time.trim())
  if (!match) throw new Error(`${name} is not a CSS time: "${time}"`)
  return Number(match[1]) * (match[2] === 's' ? 1000 : 1)
}

/** The word CommandBlock.astro wrote into `data-<key>`; a missing one is an error, never an empty label. */
function word(el: HTMLElement, key: 'idle' | 'copied' | 'blocked'): string {
  const value = el.dataset[key]
  if (value === undefined) throw new Error(`the command block has no data-${key} word`)
  return value
}

async function copy(button: HTMLButtonElement, hold: number): Promise<void> {
  const block = button.closest<HTMLElement>('[data-command-block]')
  const command = block?.querySelector<HTMLElement>('[data-command]')
  const status = block?.querySelector<HTMLElement>('[data-copy-status]')
  if (!block || !command || !status) throw new Error('a copy button sits outside a command block')
  let state: 'copied' | 'blocked'
  try {
    await navigator.clipboard.writeText(command.textContent ?? '')
    state = 'copied'
  } catch {
    getSelection()?.selectAllChildren(command)
    state = 'blocked'
  }
  block.dataset['state'] = state
  // The meters boot (meters-boot.ts) follows a copy, not a press.
  if (state === 'copied') block.dispatchEvent(new Event('copied', { bubbles: true }))
  button.textContent = word(button, state)
  status.textContent = word(status, state)
  clearTimeout(backToIdle.get(button))
  if (state === 'copied') {
    backToIdle.set(
      button,
      window.setTimeout(() => {
        block.dataset['state'] = 'idle'
        button.textContent = word(button, 'idle')
        status.textContent = ''
      }, hold)
    )
  }
}
