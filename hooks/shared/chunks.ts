// A list kept in `$.state` as small chunks instead of one value: each change writes only the chunks it touched.
//
// What a hook moves through `$.state` is copied whole, and a list a tool call changes (its steps, step log, details)
// grows with the turn: written whole, the 300th call of a turn moved about 200 kB. Here the list is cut into chunks of
// CHUNK items at fixed places: item `i` of the list is item `base + i` of all the list has ever held, and that
// lives in chunk `floor((base + i) / CHUNK)`. Items leave from the front (a cap) and arrive at the end, so a change
// rewrites the last chunk, and a chunk the front has left behind is written empty once. An item changed in place, or
// one inserted before the end, rewrites its own chunk and those after it.
//
// The owner keeps the chunks under a StateFamily key, one member per chunk number, and an index (the base and the
// length) beside it: a reload reads the index, then each chunk it names. The engine's rule keeps `$` and the state's
// literals in the owner's file, so this file only works out what to write and puts a read back together.
// shortcut: `$.state` has no delete, so a chunk the front left behind stays as [], one per 20 items a session ever
// held (a few hundred tiny members in a long session); drop them if the engine adds a delete.
import type { ChunkIndex } from '../../types'

/** Items in one chunk: about 2 to 5 kB of the lists it holds. */
export const CHUNK = 20

/**
 * What is written of a list: each chunk as written, by number, the index (undefined before the first write, or after
 * one that failed), and where the list's first item stands among all it has held.
 */
export type Written<T> = { chunks: Map<number, readonly T[]>; index: ChunkIndex | undefined; base: number }

/** A list's writes: the chunks to write, by number (an emptied one as []), and the index when it moved. */
export type ChunkWrites<T> = { chunks: [number, readonly T[]][]; index: ChunkIndex | undefined }

/**
 * Nothing written yet: the next write writes every chunk and the index.
 * @param base where the list's first item stands, when it is known (a read that could not be put back together)
 * @returns the record
 */
export const nothingWritten = <T>(base = 0): Written<T> => ({ chunks: new Map(), index: undefined, base })

/**
 * How many items left the list's front: the place the new list's first item had in the old one. A new list whose
 * first item the old one never held (a list started again, or an item put before every other) counts the old
 * list as gone only when it is empty; otherwise nothing left, and the chunks it shifted are written again.
 * @param was the list as last written
 * @param now the list now
 * @returns the items that left the front
 */
export function frontDrop<T>(was: readonly T[], now: readonly T[]): number {
  const [first] = now

  if (now.length === 0 || first === undefined) return was.length
  const at = was.indexOf(first)

  return at < 0 ? 0 : at
}

/**
 * The chunk numbers an index covers, first to last.
 * @param index the list's index
 * @returns the numbers
 */
export function chunksOf(index: ChunkIndex): number[] {
  if (index.length === 0) return []
  const first = Math.floor(index.base / CHUNK)
  const last = Math.floor((index.base + index.length - 1) / CHUNK)

  return Array.from({ length: last - first + 1 }, (_, k) => first + k)
}

/**
 * What to write for the list as it is now, and the record of it as written: every chunk whose items differ (by
 * identity: a list's unchanged items are the same objects from one change to the next), every chunk the front
 * left since the last write as [], and the index when the base or the length moved. The record changes at once, before
 * any write is made, so two changes in flight each see the other's.
 * @param written what was last written; changed to what this write leaves
 * @param was the list as last written
 * @param now the list now
 * @returns the writes
 */
export function chunkWrites<T>(written: Written<T>, was: readonly T[], now: readonly T[]): ChunkWrites<T> {
  written.base += frontDrop(was, now)
  const index = { base: written.base, length: now.length }
  const live = new Set(chunksOf(index))
  const chunks: [number, readonly T[]][] = []

  for (const c of live) {
    const items = now.slice(Math.max(0, c * CHUNK - index.base), (c + 1) * CHUNK - index.base)
    const had = written.chunks.get(c)

    if (had === undefined || had.length !== items.length || items.some((x, k) => x !== had[k])) chunks.push([c, items])
  }
  for (const c of written.chunks.keys()) if (!live.has(c)) chunks.push([c, []])

  for (const [c, items] of chunks) {
    if (items.length === 0) written.chunks.delete(c)
    else written.chunks.set(c, items)
  }
  const isMoved = written.index === undefined || written.index.base !== index.base || written.index.length !== index.length

  written.index = index

  return { chunks, index: isMoved ? index : undefined }
}

/**
 * The list put back together from its chunks, as a reload reads them, and the record of it as written.
 * @param index the list's index
 * @param read each chunk the index covers, in `chunksOf` order
 * @returns the list and what is written of it
 * @throws when a chunk is missing or holds other than the index says: a write that stopped between its sets
 */
export function joinChunks<T>(index: ChunkIndex, read: readonly (readonly T[])[]): { list: T[]; written: Written<T> } {
  const numbers = chunksOf(index)
  const list = read.flat()

  if (read.length !== numbers.length || list.length !== index.length) {
    throw new Error(`chunked list: the index holds ${index.length} items in ${numbers.length} chunks, the chunks ${list.length} in ${read.length}`)
  }
  const chunks = new Map<number, readonly T[]>()

  numbers.forEach((c, k) => {
    const items = read[k]

    if (items !== undefined && items.length > 0) chunks.set(c, items)
  })

  return { list, written: { chunks, index, base: index.base } }
}
