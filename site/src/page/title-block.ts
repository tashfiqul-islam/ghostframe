// Title blocks: each section's band reports the section's row range on the cell grid, `floor(top / 16)` to
// `floor(bottom / 16)` (HANDOFF section 5), read from the real layout; inside a scaled stage, divided by its k.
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
  '10': [567, 623],
  // The footer, Page-1440-b's last band.
  '11': [623, 667],
  // The release notes' header band (Releases-1440: rows 6 to 46).
  releases: [6, 46]
}

export function rowRange(from: number, to: number): string {
  return `${from} ${words.titleBlock.to} ${to}`
}

/** Writes every title block's measured row range under `root`, and again whenever the page's size changes. */
export function wireTitleBlocks(root: ParentNode): void {
  const blocks = [...root.querySelectorAll<HTMLElement>('[data-title-block]')].map(block => {
    const section = block.closest('section, footer')
    const range = block.querySelector<HTMLElement>('[data-range]')
    if (!section || !range?.querySelector('[data-rows]'))
      throw new Error('a title block must open a section or the footer and hold a [data-range] with [data-rows]')
    return { block, section, range }
  })
  if (blocks.length === 0) return
  const cell = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--cell-h'))
  if (!(cell > 0)) throw new Error('tokens.css declares no --cell-h')
  const write = () => {
    for (const block of blocks) {
      const box = block.section.getBoundingClientRect()
      // Real rows, as the row ruler draws them. Inside a scaled stage (HANDOFF section 9) the rows below the stage's top
      // are the stage's own, its drawn pixels divided by k.
      const stage = block.section.closest<HTMLElement>('[data-stage-scaled]')
      const frame = stage?.getBoundingClientRect()
      const k = stage && frame ? frame.width / stage.offsetWidth : 1
      const top = frame?.top ?? 0
      const row = (y: number) => Math.floor((top + (y - top) / k + scrollY) / cell)
      const text = rowRange(row(box.top), row(box.bottom))
      block.block.dataset['measured'] = ''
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
