import { expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { builtFile, builtPages } from './pages'

test('lists every built page by the URL it is served at, the 404 by its file', () => {
  const dist = mkdtempSync(join(tmpdir(), 'dist-'))
  for (const file of ['index.html', 'releases/index.html', '404.html', 'releases/feed.xml', '_astro/page.abc.js']) {
    mkdirSync(dirname(join(dist, file)), { recursive: true })
    writeFileSync(join(dist, file), '')
  }
  expect(builtPages(dist)).toEqual(['/', '/404.html', '/releases/'])
})

test('finds the file each page URL is built to', () => {
  expect(builtFile('dist', '/')).toBe(join('dist', 'index.html'))
  expect(builtFile('dist', '/releases/')).toBe(join('dist', 'releases', 'index.html'))
  expect(builtFile('dist', '/404.html')).toBe(join('dist', '404.html'))
})
