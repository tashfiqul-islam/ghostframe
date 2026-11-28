// Title blocks: each section's band reports the section's row range on the cell grid, `floor(top / 16)` to
// `floor(bottom / 16)` (HANDOFF section 5), read from the real layout and divided by the hero stage's scale.
import { words } from '../content/words'

// The 1440 ranges of Page-1440-a and Page-1440-b, by file number. The build prints them as the text a page keeps
// without JavaScript (design inventory, item 41); the script replaces them with the measured range.
export const ROWS_AT_1440: Record<string, readonly [from: number, to: number]> = {
  '01': [56, 100],
  '02': [100, 166],
  '03': [166, 265],
  '04': [265, 337],
  '05': [338, 397],
  '06': [397, 462],
  '07': [462, 508],
  '08': [508, 539],
  '09': [539, 567],
  '10': [567, 623]
}

export function rowRange(from: number, to: number): string {
  return `${from} ${words.titleBlock.to} ${to}`
}

/** Writes every title block's measured row range under `root`, and again whenever the page's size changes. */
export function wireTitleBlocks(root: ParentNode): void {
  const blocks = [...root.querySelectorAll<HTMLElement>('[data-title-block]')].map(block => {
    const section = block.closest('section')
    const range = block.querySelector<HTMLElement>('[data-range]')
    if (!section || !range?.querySelector('[data-rows]')) throw new Error('a title block must open a section and hold a [data-range] with [data-rows]')
    return { section, range }
  })
  if (blocks.length === 0) return
  const tokens = getComputedStyle(document.documentElement)
  const token = (name: string): string => {
    const value = tokens.getPropertyValue(name).trim()
    if (!value) throw new Error(`tokens.css declares no ${name}`)
    return value
  }
  const narrow = matchMedia(`(max-width: ${token('--bp-narrow')})`)
  const stage = parseFloat(token('--stage-w'))
  const cell = parseFloat(token('--cell-h'))
  const write = () => {
    // HANDOFF section 9: from the 390 layout up to 1440 the stage keeps 1440's grid, scaled by width / 1440.
    const scale = narrow.matches ? 1 : Math.min(1, document.documentElement.clientWidth / stage)
    for (const block of blocks) {
      const box = block.section.getBoundingClientRect()
      const row = (y: number) => Math.floor((y + scrollY) / scale / cell)
      const text = rowRange(row(box.top), row(box.bottom))
      if (block.range.querySelector('[data-rows]')?.textContent === text) continue
      // A fresh copy replaces the range: new boxes are not layout shifts, while text that slides inside an edited,
      // right-aligned range is.
      const fresh = block.range.cloneNode(true)
      const rows = fresh instanceof HTMLElement ? fresh.querySelector('[data-rows]') : null
      if (!(fresh instanceof HTMLElement) || !rows) throw new Error('a title block range lost its [data-rows]')
      rows.textContent = text
      block.range.replaceWith(fresh)
      block.range = fresh
    }
  }
  // The body's size changes whenever a section above moves or the width changes; the first callback writes at once.
  new ResizeObserver(write).observe(document.body)
}
