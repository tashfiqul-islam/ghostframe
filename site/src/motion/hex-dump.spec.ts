import { expect, test } from 'bun:test'
import { hexDump } from './hex-dump'

test("lays text out as Boot.dc.html's hex dump: six bytes a row, the offset in hex, the bytes as text", () => {
  expect(hexDump('ghostframe: the', 2)).toEqual([
    { offset: '0000', hex: '67 68 6f 73 74 66', ascii: 'ghostf' },
    { offset: '0006', hex: '72 61 6d 65 3a 20', ascii: 'rame: ' }
  ])
})

test('repeats the text to fill the rows, as the board does from row 002a', () => {
  expect(hexDump('abcd', 2)).toEqual([
    { offset: '0000', hex: '61 62 63 64 61 62', ascii: 'abcdab' },
    { offset: '0006', hex: '63 64 61 62 63 64', ascii: 'cdabcd' }
  ])
})

test('shows a byte outside printable ASCII as a dot, as a hex dump does', () => {
  expect(hexDump('×', 1)[0]).toEqual({ offset: '0000', hex: 'c3 97 c3 97 c3 97', ascii: '......' })
})

test('fails on empty text, which has no bytes to repeat', () => {
  expect(() => hexDump('', 1)).toThrow('no bytes')
})
