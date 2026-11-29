import { expect, test } from 'claude-code/testing'

import { mergedDetails } from '../../hooks/cockpit/keys/details'
import { CHUNK, chunksOf, chunkWrites, frontDrop, joinChunks, nothingWritten, type Written } from '../../hooks/shared/chunks'
import type { StepDetail } from '../../types'

type Item = { n: number }

const items = (from: number, to: number): Item[] => Array.from({ length: to - from }, (_, k) => ({ n: from + k }))

/** The chunks a write touched, by number, each as its items' numbers. */
const touched = (writes: ReturnType<typeof chunkWrites<Item>>) => writes.chunks.map(([c, xs]) => [c, xs.map(x => x.n)] as const)

test('a list written once writes each of its chunks and its index; written again unchanged, nothing', () => {
  const written: Written<Item> = nothingWritten()
  const list = items(0, CHUNK * 2 + 5)
  const first = chunkWrites(written, [], list)

  expect(first.chunks.map(([c, xs]) => [c, xs.length])).toEqual([
    [0, CHUNK],
    [1, CHUNK],
    [2, 5]
  ])
  expect(first.index).toEqual({ base: 0, length: CHUNK * 2 + 5 })
  expect(chunkWrites(written, list, list)).toEqual({ chunks: [], index: undefined })
})

test('an item added at the end writes the last chunk alone', () => {
  const written: Written<Item> = nothingWritten()
  const list = items(0, CHUNK * 3 - 1)

  chunkWrites(written, [], list)
  const added = chunkWrites(written, list, [...list, { n: 999 }])

  expect(touched(added).map(([c, ns]) => [c, ns.length, ns.at(-1)])).toEqual([[2, CHUNK, 999]])
  expect(added.index).toEqual({ base: 0, length: CHUNK * 3 })
})

test('items leaving the front write each chunk left behind as [] and the first one cut, never the ones after', () => {
  const written: Written<Item> = nothingWritten()
  const list = items(0, CHUNK * 4)

  chunkWrites(written, [], list)
  const after = chunkWrites(written, list, list.slice(CHUNK + 3))

  expect(touched(after).map(([c, ns]) => [c, ns.length])).toEqual([
    [1, CHUNK - 3],
    [0, 0]
  ])
  expect(after.index).toEqual({ base: CHUNK + 3, length: CHUNK * 3 - 3 })
})

test('an item changed in place writes its own chunk; one put before the end writes its chunk and those after', () => {
  const written: Written<Item> = nothingWritten()
  const list = items(0, CHUNK * 3)

  chunkWrites(written, [], list)
  const changed = list.with(CHUNK + 1, { n: -1 })
  expect(touched(chunkWrites(written, list, changed)).map(([c]) => c)).toEqual([1])

  const inserted = [...changed.slice(0, CHUNK + 5), { n: -2 }, ...changed.slice(CHUNK + 5)]
  expect(touched(chunkWrites(written, changed, inserted)).map(([c]) => c)).toEqual([1, 2, 3])
})

test('the chunks read back make the list again; a chunk missing or short fails the read', () => {
  const written: Written<Item> = nothingWritten(7)
  const list = items(7, 7 + CHUNK * 2 + 4)
  const { index } = chunkWrites(written, [], list)

  if (index === undefined) throw new Error('the first write moves the index')
  const read = chunksOf(index).map(c => written.chunks.get(c) ?? [])
  const back = joinChunks(index, read)

  expect(back.list).toEqual(list)
  // What was read is what is written: the next write of the same list writes nothing.
  expect(chunkWrites(back.written, back.list, back.list)).toEqual({ chunks: [], index: undefined })
  expect(() => joinChunks(index, read.slice(1))).toThrow(/chunked list/)
  expect(() => joinChunks(index, read.with(1, read[1]?.slice(1) ?? []))).toThrow(/chunked list/)
})

test('a record started again where a read failed writes every chunk and the index at its next write', () => {
  const list = items(0, CHUNK * 2 + 3)
  const again = chunkWrites(nothingWritten<Item>(40), list, list)

  expect(again.chunks.map(([c]) => c)).toEqual([2, 3, 4])
  expect(again.index).toEqual({ base: 40, length: CHUNK * 2 + 3 })
})

test('frontDrop: the items that left the front, or all of them, or none when the first is new', () => {
  const list = items(0, 10)

  expect(frontDrop(list, list.slice(3))).toBe(3)
  expect(frontDrop(list, [])).toBe(10)
  expect(frontDrop(list, [{ n: -1 }, ...list])).toBe(0)
  expect(frontDrop([], list)).toBe(0)
})

test('the main loop`s details and agents`, kept apart, merge back in the order their calls ended', () => {
  const detail = (id: string, startAt: number, ms: number, agent?: string): StepDetail => ({
    id,
    tool: 'Bash',
    command: id,
    startAt,
    ms,
    isFailed: false,
    lines: 0,
    excerpt: [],
    patch: [],
    ...(agent === undefined ? {} : { agent })
  })
  const main = [detail('m1', 0, 10), detail('m2', 20, 10), detail('m3', 40, 5)]
  const agents = [detail('a1', 5, 10, 'x'), detail('a2', 30, 10, 'x'), detail('a3', 50, 1, 'x')]

  expect(mergedDetails(main, agents).map(d => d.id)).toEqual(['m1', 'a1', 'm2', 'a2', 'm3', 'a3'])
  expect(mergedDetails(main, []).map(d => d.id)).toEqual(['m1', 'm2', 'm3'])
})
