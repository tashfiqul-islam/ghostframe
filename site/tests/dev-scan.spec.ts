// The dev server's dependency scan reads the site's tsconfig, not the repository's, which extends engine types a fresh
// checkout lacks (the scan logs "Tsconfig not found" and skips pre-bundling). A cold cache is what makes the scan run.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, spyOn, test } from 'bun:test'
import { dev } from 'astro'

const root = fileURLToPath(new URL('..', import.meta.url))

test('the dev server starts with a cold cache and its dependency scan finds no tsconfig error', async () => {
  const cacheDir = mkdtempSync(join(tmpdir(), 'ghostframe-vite-'))
  let logged = ''
  const capture = (chunk: string | Uint8Array): boolean => {
    logged += String(chunk)
    return true
  }
  const out = spyOn(process.stdout, 'write').mockImplementation(capture)
  const err = spyOn(process.stderr, 'write').mockImplementation(capture)
  const server = await dev({ root, logLevel: 'info', vite: { cacheDir } })
  try {
    // The first request is what starts the scan.
    expect((await fetch(`http://localhost:${server.address.port}/`)).status).toBe(200)
    await Bun.sleep(3000)
  } finally {
    await server.stop()
    out.mockRestore()
    err.mockRestore()
  }
  expect(logged).not.toContain('Tsconfig not found')
  expect(logged).not.toContain('Failed to run dependency scan')
}, 20_000)
