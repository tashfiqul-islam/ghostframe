// The local server's types are the edge's: wrangler 4.168.0's getContentType for each extension dist/ holds (literals
// read from wrangler-dist/cli.js, 2026-12-02). A local type kinder than the edge's hid I2: the feed served as Atom here
// and as application/xml on Workers.
import { expect, test } from 'bun:test'
import { edgeContentType } from './content-type'

test.each([
  ['index.html', 'text/html; charset=utf-8'],
  ['a.js', 'text/javascript; charset=utf-8'],
  ['a.css', 'text/css; charset=utf-8'],
  ['a.svg', 'image/svg+xml'],
  ['a.png', 'image/png'],
  ['a.woff2', 'font/woff2'],
  ['feed.xml', 'application/xml'],
  ['a.json', 'application/json'],
  ['llms.txt', 'text/plain; charset=utf-8'],
  ['index.md', 'text/markdown; charset=utf-8']
])('%s is %s', (file, type) => {
  expect(edgeContentType(file)).toBe(type)
})
