// Temp folders a benchmark makes (#139): each is removed when the process ends, whether it finishes, calls
// `process.exit` or throws, so a run leaves no `gf-*` folder behind (tools/ci/leaks.ts guards it).
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const made: string[] = []

/**
 * A fresh temp folder, removed when the process ends.
 * @param prefix the folder's name up to its random suffix
 * @returns the folder's path
 */
export function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))

  made.push(dir)

  return dir
}

// `maxRetries`: on Windows a process that has only just exited can hold a file a moment longer.
process.on('exit', () => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true, maxRetries: 5 })
})
