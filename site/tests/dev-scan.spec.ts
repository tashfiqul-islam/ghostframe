// The dev server's dependency scan reads the site's tsconfig, not the repository's, which extends engine types a fresh
// checkout lacks (the scan logs "Tsconfig not found" and skips pre-bundling). A cold cache is what makes the scan run.
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, spyOn, test } from 'bun:test'
import { dev } from 'astro'

const root = fileURLToPath(new URL('..', import.meta.url))
const scanCap = 15_000

test('the dev server starts with a cold cache and its dependency scan finds no tsconfig error', async () => {
  const cacheDir = mkdtempSync(join(tmpdir(), 'ghostframe-vite-'))
  let logged = ''
  const capture = (chunk: string | Uint8Array): boolean => {
    logged += String(chunk)
    return true
  }
  const out = spyOn(process.stdout, 'write').mockImplementation(capture)
  const err = spyOn(process.stderr, 'write').mockImplementation(capture)
  let server: Awaited<ReturnType<typeof dev>> | undefined
  try {
    server = await dev({ root, logLevel: 'info', vite: { cacheDir } })
    // The first request starts the scan. It ends with the pre-bundled deps (deps/_metadata.json) or with the error.
    expect((await fetch(`http://localhost:${server.address.port}/`)).status).toBe(200)
    const deadline = Date.now() + scanCap
    while (!existsSync(join(cacheDir, 'deps', '_metadata.json')) && !logged.includes('dependency scan')) {
      if (Date.now() > deadline) throw new Error(`the dependency scan did not end within ${String(scanCap)} ms`)
      await Bun.sleep(100)
    }
  } finally {
    await server?.stop()
    out.mockRestore()
    err.mockRestore()
    rmSync(cacheDir, { recursive: true, force: true, maxRetries: 3 })
  }
  expect(logged).not.toContain('Tsconfig not found')
  expect(logged).not.toContain('Failed to run dependency scan')
}, 30_000)
