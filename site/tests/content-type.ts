// The Content-Type Workers static assets gives a file before dist/_headers applies: wrangler sets it at upload with
// getContentType (wrangler 4.168.0, wrangler-dist/cli.js): mime's type for the extension, plus `; charset=utf-8` on any
// text/* type. tests/serve.ts serves these and then the _headers rules over them, as the edge does, so the browser tests
// and a local run of the deployed check see the types the live site sends.
import { extname } from 'node:path'

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.xml': 'application/xml',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8'
}

/** The type the edge sends for `file` when no _headers rule sets one. */
export const edgeContentType = (file: string): string => TYPES[extname(file)] ?? 'application/octet-stream'
