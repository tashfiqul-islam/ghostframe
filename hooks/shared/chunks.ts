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

import type { ChunkIndex } from '../../types'

/** Items in one chunk: about 2 to 5 kB of the lists it holds. */
export const CHUNK = 20

/** What was last written of a list: each chunk as written, by number, and the index; undefined before the first. */
export type Written<T> = { chunks: Map<number, readonly T[]>; index: ChunkIndex | undefined }

/** A list's writes: the chunks to write, by number (an emptied one as []), and the index when it moved. */
export type ChunkWrites<T> = { chunks: [number, readonly T[]][]; index: ChunkIndex | undefined }

/** Nothing written yet. */
export const nothingWritten = <T>(): Written<T> => ({ chunks: new Map(), index: undefined })

/**
 * How many items left the list's front: the place the new list's first item had in the old one. A new list whose
 * first item the old one never held (a list started again, or an item put before every other) counts the old
 * list as gone only when it is empty; otherwise nothing left, and the chunks it shifted are written again.
 * @param was the list as last written
 * @param now the list now
 * @returns the items that left the front
 */
export function frontDrop<T>(was: readonly T[], now: readonly T[]): number {
  if (now.length === 0) return was.length
  const at = was.indexOf(now[0] as T)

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
 * left since the last write as [], and the index when the base or the length moved.
 * @param written what was last written; changed to what this write leaves
 * @param list the list now
 * @param base the place of its first item among all it has held
 * @returns the writes
 */
export function chunkWrites<T>(written: Written<T>, list: readonly T[], base: number): ChunkWrites<T> {
  const index = { base, length: list.length }
  const live = new Set(chunksOf(index))
  const chunks: [number, readonly T[]][] = []

  for (const c of live) {
    const items = list.slice(Math.max(0, c * CHUNK - base), (c + 1) * CHUNK - base)
    const was = written.chunks.get(c)

    if (was === undefined || was.length !== items.length || items.some((x, k) => x !== was[k])) chunks.push([c, items])
  }
  for (const c of written.chunks.keys()) if (!live.has(c)) chunks.push([c, []])

  for (const [c, items] of chunks) {
    if (items.length === 0) written.chunks.delete(c)
    else written.chunks.set(c, items)
  }
  const moved = written.index === undefined || written.index.base !== base || written.index.length !== list.length

  written.index = index

  return { chunks, index: moved ? index : undefined }
}

/**
 * The list put back together from its chunks, as a reload reads them, and the record of it as written.
 * @param index the list's index
 * @param read each chunk the index covers, in `chunksOf` order
 * @returns the list and what is written of it
 */
export function joinChunks<T>(index: ChunkIndex, read: readonly (readonly T[])[]): { list: T[]; written: Written<T> } {
  const numbers = chunksOf(index)
  const list = read.flat()

  // A chunk missing or cut short: the list cannot be told, so the read fails rather than give part of it.
  if (read.length !== numbers.length || list.length !== index.length) {
    throw new Error(`chunked list: the index holds ${index.length} items in ${numbers.length} chunks, the chunks ${list.length} in ${read.length}`)
  }
  const chunks = new Map<number, readonly T[]>()

  numbers.forEach((c, k) => {
    const items = read[k]

    if (items !== undefined && items.length > 0) chunks.set(c, items)
  })

  return { list, written: { chunks, index } }
}
