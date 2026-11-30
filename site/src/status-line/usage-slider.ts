// The status line section's usage slider (GLOSSARY: status line; HANDOFF 7.2): shows the range and drives one number.
// The range is native, so the arrows move 1, Page Up and Page Down 10, Home and End to the ends. Each input sets the
// numeral and the context tile's percentage, meter and text value; where the usage crosses facts.eyeThresholds (held
// equal to them by status-line.spec.ts) the section's state, the tile's and the meter's tone change, the CSS turns
// every colour over 240 ms (StatusSection.astro), and the live region says the new tone, once per change.
import { TONES, toneOf } from '../content/status-line'

function find(root: ParentNode, selector: string): HTMLElement {
  const el = root.querySelector(selector)
  if (!(el instanceof HTMLElement)) throw new Error(`the status line section has no ${selector}`)
  return el
}

export function wireUsageSlider(root: ParentNode): void {
  const section = find(root, '[data-usage]')
  const range = find(section, 'input[type="range"]')
  if (!(range instanceof HTMLInputElement)) throw new Error('the status line section has no range input')
  const number = find(section, '[data-usage-number]')
  const live = find(section, '[data-usage-live]')
  const tile = find(section, '[data-usage-tile] [data-tile]')
  const percent = find(tile, 'b')
  const meter = find(tile, '[role="meter"]')
  const reading = section.dataset['reading']
  const said = (section.dataset['tones'] ?? '').split(' ')
  if (!reading || said.length !== TONES.length) throw new Error('the status line section lacks its reading and tone words')

  range.addEventListener('input', () => {
    const value = String(range.valueAsNumber)
    const tone = toneOf(range.valueAsNumber)
    const word = said[TONES.indexOf(tone)]!
    number.textContent = value
    percent.textContent = `${value}%`
    meter.style.setProperty('--v', value)
    meter.setAttribute('aria-valuenow', value)
    meter.setAttribute('aria-valuetext', reading.replace('{value}', value).replace('{tone}', word))
    if (section.dataset['state'] === tone) return
    section.dataset['state'] = tone
    tile.dataset['tone'] = tone
    meter.dataset['tone'] = tone
    live.textContent = word
  })
  find(section, '[data-usage-control]').hidden = false
  section.toggleAttribute('data-live', true)
}
