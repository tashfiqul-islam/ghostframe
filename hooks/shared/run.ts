// Programs the hooks start, each by its absolute path (shared/program.ts), never by a bare name.
import type { EngineInterface } from 'claude-code'

import { programPlaces } from './program'

// The platform and PATH, read once, and each program's path, looked up once: none of them moves in a session.
let where: Promise<{ platform: string | undefined; path: string | undefined }> | undefined
const found = new Map<string, Promise<string | undefined>>()

/** Forgets the platform, PATH and every program found: for a test that starts another machine. */
export function forgetPrograms(): void {
  where = undefined
  found.clear()
}

/**
 * The first of `places`, in order, that holds a file.
 * @param $ the engine interface
 * @param places the absolute paths to look at
 * @returns the path, or undefined when none holds a file
 */
async function firstThere($: EngineInterface, places: readonly string[]): Promise<string | undefined> {
  // Every place asked at once; the first, in PATH's order, that holds the program wins. A place the engine refuses to
  // look at (a network location on PATH) is never run from: it counts as holding nothing.
  const there = await Promise.all(places.map(async place => $.fs.exists(place).catch(() => false)))

  return places.find((_, i) => there[i] === true)
}

/**
 * A program's absolute path, found through the engine: the first place `programPlaces` names that `$.fs.exists` finds.
 * Looked up once per program.
 * @param $ the engine interface
 * @param name the program (`git`, `bun`, `node`)
 * @returns the path, or undefined when no absolute folder on PATH holds it
 */
export function programOn($: EngineInterface, name: string): Promise<string | undefined> {
  let at = found.get(name)

  if (at === undefined) {
    where ??= (async () => ({ platform: (await $.session.info()).platform, path: (await $.env.get('PATH')) ?? (await $.env.get('Path')) }))()
    const known = where

    at = (async () => {
      const { platform, path } = await known

      return firstThere($, programPlaces(name, path, platform))
    })()
    found.set(name, at)
  }

  return at
}

/**
 * Runs a program by its absolute path (`programOn`), never by its bare name. Rejects, as a command that cannot start
 * does, when no absolute folder on PATH holds it.
 * @param $ the engine interface
 * @param argv the program's name and its arguments
 * @param init as `$.process.run` takes it
 * @returns what it printed
 */
export async function runProgram(
  $: EngineInterface,
  argv: readonly [string, ...string[]],
  init?: Parameters<EngineInterface['process']['run']>[1]
): ReturnType<EngineInterface['process']['run']> {
  const [name, ...args] = argv
  const file = await programOn($, name)

  if (file === undefined) throw new Error(`${name} is not in any absolute folder on PATH`)

  return $.process.run([file, ...args], init)
}
