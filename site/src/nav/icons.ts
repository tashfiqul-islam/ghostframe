// The site's icons (HANDOFF section 17): drawn on a 24 px grid with 1.5 px square-capped strokes in currentColor.
// Source uses GitHub's official mark (octicons mark-github-24, filled) instead of a drawn repository glyph.
const STROKED = {
  docs: '<path d="M4.75 4.75h5.5a2 2 0 0 1 1.75 1.5 2 2 0 0 1 1.75-1.5h5.5v13.5h-5.5a2 2 0 0 0-1.75 1 2 2 0 0 0-1.75-1h-5.5z"/><path d="M12 6.25v13"/>',
  feed: '<path d="M5 11a8 8 0 0 1 8 8M5 5a14 14 0 0 1 14 14"/><rect x="4.25" y="16.75" width="3" height="3"/>',
  arrow: '<path d="M5 12h13M13 6.5l5.5 5.5-5.5 5.5"/>',
  copy: '<path d="M8.75 8.75h10.5v10.5H8.75z"/><path d="M15.25 8.75v-4H4.75v10.5h4"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  out: '<path d="M10.25 5.75h-4.5v12.5h12.5v-4.5"/><path d="M13.75 4.75h5.5v5.5M19 5l-7.25 7.25"/>'
}

const GITHUB =
  '<path fill="currentColor" stroke="none" d="M12.5.75C6.146.75 1 5.896 1 12.25c0 5.089 3.292 9.387 7.863 10.91.575.101.79-.244.79-.546 0-.273-.014-1.178-.014-2.142-2.889.532-3.636-.704-3.866-1.35-.13-.331-.69-1.352-1.18-1.625-.402-.216-.977-.748-.014-.762.906-.014 1.553.834 1.769 1.179 1.035 1.74 2.688 1.25 3.349.948.1-.747.402-1.25.733-1.538-2.559-.287-5.232-1.279-5.232-5.678 0-1.25.445-2.285 1.178-3.09-.115-.288-.517-1.467.115-3.048 0 0 .963-.302 3.163 1.179.92-.259 1.897-.388 2.875-.388.977 0 1.955.13 2.875.388 2.2-1.495 3.162-1.179 3.162-1.179.633 1.581.23 2.76.115 3.048.733.805 1.179 1.825 1.179 3.09 0 4.413-2.688 5.39-5.247 5.678.417.36.776 1.05.776 2.128 0 1.538-.014 2.774-.014 3.162 0 .302.216.662.79.547C20.709 21.637 24 17.324 24 12.25 24 5.896 18.854.75 12.5.75Z"/>'

export type IconName = keyof typeof STROKED | 'github'

/** The icon as an `aria-hidden` inline SVG of `size` px; its control carries the name. */
export function icon(name: IconName, size: number): string {
  const body = name === 'github' ? GITHUB : STROKED[name]
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter">${body}</svg>`
}
