// Temp folders for the specs, as the status line's (statusline/testenv.ts, #185): a spec takes each folder from
// tempDir and registers afterAll(removeTemp), so the folders go when its file is done, a failed test included. A spec
// never calls mkdtempSync itself.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const made: string[] = []

/** A fresh folder under the system temp folder, named `prefix` plus a random suffix, removed by `removeTemp`. */
export function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  made.push(dir)
  return dir
}

/** Removes every folder `tempDir` made (git's read-only pack files included, retried while Windows holds them). */
export function removeTemp(): void {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 5 })
}
