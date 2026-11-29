// The hexagonal lattice tile (HANDOFF section 8): the handoff's hex.svg, one stroked path on a 16 x 27.713 tile, without
// its metadata. The footer masks it over its body and its wordmark, repeated at that size.
const PATH = 'M0 4.619L8 0L16 4.619M0 4.619V13.856M16 4.619V13.856M0 13.856L8 18.475L16 13.856M8 18.475V27.713'
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="27.713" viewBox="0 0 16 27.713"><path d="${PATH}" fill="none" stroke="#000" stroke-width="1"/></svg>`

/** The tile as a data URI, for a CSS `url()`. */
export const HEX_LATTICE = `data:image/svg+xml,${encodeURIComponent(SVG)}`
