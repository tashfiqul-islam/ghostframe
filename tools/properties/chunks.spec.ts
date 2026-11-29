// Properties of chunked lists (hooks/shared/chunks.ts): whatever a list goes through (items added, cut from the front,
// changed in place, put before the end, the list started again), the chunks written so far, read back as a reload
// reads them, make the list as it is, and a write touches only the chunks whose items changed.
import { describe, test } from 'bun:test'
import * as fc from 'fast-check'

import { CHUNK, chunksOf, chunkWrites, frontDrop, joinChunks, nothingWritten, type Written } from '../../hooks/shared/chunks'

type Item = { n: number }

// One change to the list, as its owners make them.
type Change =
  | { kind: 'add'; count: number }
  | { kind: 'cut'; count: number }
  | { kind: 'change'; at: number }
  | { kind: 'insert'; at: number }
  | { kind: 'restart' }

const change: fc.Arbitrary<Change> = fc.oneof(
  fc.record({ kind: fc.constant('add' as const), count: fc.integer({ min: 1, max: CHUNK * 2 }) }),
  fc.record({ kind: fc.constant('cut' as const), count: fc.integer({ min: 1, max: CHUNK * 2 }) }),
  fc.record({ kind: fc.constant('change' as const), at: fc.nat() }),
  fc.record({ kind: fc.constant('insert' as const), at: fc.nat() }),
  fc.record({ kind: fc.constant('restart' as const) })
)

let next = 0
const item = (): Item => ({ n: next++ })

function apply(list: readonly Item[], c: Change): Item[] {
  switch (c.kind) {
    case 'add':
      return [...list, ...Array.from({ length: c.count }, item)]
    case 'cut':
      return list.slice(c.count)
    case 'change':
      return list.length === 0 ? [...list] : list.with(c.at % list.length, item())
    case 'insert': {
      const at = list.length === 0 ? 0 : c.at % list.length

      return [...list.slice(0, at), item(), ...list.slice(at)]
    }
    case 'restart':
      return []
  }
}

describe('chunked lists', () => {
  test('the chunks written so far, read back, make the list as it is', () => {
    fc.assert(
      fc.property(fc.array(change, { maxLength: 40 }), changes => {
        // The host's state: every chunk and the index as last written.
        const stored = new Map<number, readonly Item[]>()
        let index = { base: 0, length: 0 }
        const written: Written<Item> = nothingWritten()
        let list: Item[] = []
        let base = 0

        for (const c of changes) {
          const now = apply(list, c)

          base += frontDrop(list, now)
          const writes = chunkWrites(written, now, base)

          for (const [n, xs] of writes.chunks) stored.set(n, xs)
          if (writes.index !== undefined) index = writes.index
          list = now
        }

        return (
          JSON.stringify(
            joinChunks(
              index,
              chunksOf(index).map(n => stored.get(n) ?? [])
            ).list
          ) === JSON.stringify(list)
        )
      })
    )
  })

  test('items added at the end write at most the chunks they land in', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: CHUNK * 5 }), fc.integer({ min: 1, max: CHUNK * 3 }), (had, added) => {
        const written: Written<Item> = nothingWritten()
        const list = Array.from({ length: had }, item)

        chunkWrites(written, list, 0)
        const writes = chunkWrites(written, [...list, ...Array.from({ length: added }, item)], 0)
        const first = Math.floor(had / CHUNK)
        const last = Math.floor((had + added - 1) / CHUNK)

        return writes.chunks.every(([n]) => n >= first && n <= last) && writes.chunks.length === last - first + 1
      })
    )
  })
})
