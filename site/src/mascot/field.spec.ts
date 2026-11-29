// field.json's shape, which paintField relies on without defaults: a row per line, a character per cell, a brightness
// byte per cell.
import { expect, test } from 'bun:test'
import { z } from 'astro/zod'
import field from './field.json'

const fieldSchema = z.object({
  cols: z.number().int().positive(),
  rows: z.number().int().positive(),
  ex: z.number().int().nonnegative(),
  ey: z.number().int().nonnegative(),
  chars: z.array(z.string()),
  v: z.string()
})

test('field.json holds rows x cols cells: one string of cols characters per row, one brightness byte per cell', () => {
  const f = fieldSchema.parse(field)
  expect(f.chars).toHaveLength(f.rows)
  expect(f.chars.filter(row => row.length !== f.cols)).toEqual([])
  expect(atob(f.v)).toHaveLength(f.cols * f.rows)
  expect(f.ex).toBeLessThan(f.cols)
  expect(f.ey).toBeLessThan(f.rows)
})
