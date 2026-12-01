// The boot curtain's hex dump (HANDOFF 10.1: "the page's own copy, encoded"; Boot.dc.html rows 0000 to 00ea): the
// text's UTF-8 bytes six to a row, repeated to fill the rows, built at build time.

const PER_ROW = 6

/** `rows` rows of `text`'s bytes: each row's offset (4 hex digits), its bytes in hex, and the bytes as text, a byte
 * outside printable ASCII shown as a dot. */
export function hexDump(text: string, rows: number): { offset: string; hex: string; ascii: string }[] {
  const bytes = new TextEncoder().encode(text)
  if (bytes.length === 0) throw new Error('hexDump: the text has no bytes to repeat')
  return Array.from({ length: rows }, (_, row) => {
    const start = row * PER_ROW
    const line = Array.from({ length: PER_ROW }, (_byte, i) => bytes[(start + i) % bytes.length]!)
    return {
      offset: start.toString(16).padStart(4, '0'),
      hex: line.map(b => b.toString(16).padStart(2, '0')).join(' '),
      ascii: line.map(b => (b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : '.')).join('')
    }
  })
}
