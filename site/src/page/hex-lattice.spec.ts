import { expect, test } from 'bun:test'
import { HEX_LATTICE } from './hex-lattice'

const PATH = 'M0 4.619L8 0L16 4.619M0 4.619V13.856M16 4.619V13.856M0 13.856L8 18.475L16 13.856M8 18.475V27.713'

test('the lattice tile is one stroked path, 16 x 27.713, as an SVG data URI without metadata', () => {
  expect(HEX_LATTICE.startsWith('data:image/svg+xml,')).toBe(true)
  const svg = decodeURIComponent(HEX_LATTICE.slice('data:image/svg+xml,'.length))
  expect(svg).toBe(
    `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="27.713" viewBox="0 0 16 27.713"><path d="${PATH}" fill="none" stroke="#000" stroke-width="1"/></svg>`
  )
  expect(svg).not.toContain('metadata')
})
