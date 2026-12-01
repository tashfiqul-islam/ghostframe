// The deployed-site check (ADR 0020, stack.md Headers): `curl -sSI` on each URL the edge could get wrong, one GET on /
// for the injected-script scan, and one GET on a hashed stylesheet for its compression. checkDeployed holds the rules;
// deployed.spec.ts tests them.
// Usage: bun tests/deployed.ts [origin]. The origin defaults to src/site.ts's. Prints each finding; exits 1 on any.
// shortcut: no retry. A first deploy whose certificate is still pending fails, and the owner reruns the job; add a
// bounded retry if that happens on deploys after the first.
import { readdirSync, readFileSync } from 'node:fs'
import { devNull } from 'node:os'
import { join } from 'node:path'
import { origin } from '../src/site'
import { removeTemp, tempDir } from './temp-dir'

export interface Answer {
  status: number
  headers: Headers
  body?: string
}
export type Responses = ReadonlyMap<string, Answer>

/** What `curl -sSI` (or `-D -`) prints, read: the last header block, since a followed redirect prints one each. */
export function parseHead(text: string): { status: number; headers: Headers } {
  const blocks = text
    .replace(/\r\n/g, '\n')
    .split(/\n\n+/)
    .filter(b => /^HTTP\/\S+ \d{3}/.test(b))
  const block = blocks.at(-1)
  if (block === undefined) throw new Error(`no HTTP status line in curl's output: ${JSON.stringify(text.slice(0, 200))}`)
  const [first, ...lines] = block.split('\n')
  const headers = new Headers()
  for (const line of lines) {
    const at = line.indexOf(':')
    if (at > 0) headers.append(line.slice(0, at).trim(), line.slice(at + 1).trim())
  }
  return { status: Number(first!.split(' ')[1]), headers }
}

const HTML = 'text/html'
const MARKDOWN = 'text/markdown; charset=utf-8'
const TEXT = 'text/plain; charset=utf-8'

/** Each URL's expected status and exact headers; HTML's content-type compares its media type alone. */
const RULES: Record<string, { status: number; headers?: Record<string, string> }> = {
  '/releases/': { status: 200 },
  '/index.md': { status: 200, headers: { 'content-type': MARKDOWN } },
  '/releases/index.md': { status: 200, headers: { 'content-type': MARKDOWN } },
  '/llms.txt': { status: 200, headers: { 'content-type': TEXT } },
  '/robots.txt': { status: 200, headers: { 'content-type': TEXT } },
  '/sitemap.xml': { status: 200, headers: { 'content-type': 'application/xml' } },
  '/releases/feed.xml': { status: 200, headers: { 'content-type': 'application/atom+xml; charset=utf-8' } },
  '/does-not-exist/': { status: 404, headers: { 'content-type': HTML } },
  '/404.html': { status: 200 },
  '/.well-known/ard.json': { status: 404 }
}

/** Every path the check asks for, besides one /_astro/*.css the caller picks from dist/. */
export const PATHS = ['/', '/releases', ...Object.keys(RULES)]

const INJECTED = ['cloudflareinsights', 'email-decode', 'rocket-loader']
const scriptTags = (html: string): string[] => html.match(/<script\b[^>]*>/gi) ?? []

/**
 * The findings, one per broken rule, each naming its URL. `responses` is keyed by path; `built.csp` is the CSP line of
 * dist/_headers and `built.dist` the text of dist/index.html, which / must not grow a script beyond.
 */
export function checkDeployed(responses: Responses, built: { csp: string; dist: string }): string[] {
  const findings: string[] = []
  const header = (path: string, r: Answer, name: string, want: string) => {
    const got = r.headers.get(name)
    const value = got !== null && want === HTML ? got.split(';')[0]!.trim() : got
    if (value !== want) findings.push(`${path}: ${name} is ${got === null ? 'missing' : JSON.stringify(got)}, not "${want}"`)
  }
  const status = (path: string, r: Answer, want: number) => {
    if (r.status !== want) findings.push(`${path}: status is ${r.status}, not ${want}`)
  }
  const get = (path: string): Answer | undefined => {
    const r = responses.get(path)
    if (!r) findings.push(`${path}: no response`)
    return r
  }

  const root = get('/')
  if (root) {
    status('/', root, 200)
    header('/', root, 'content-type', HTML)
    header('/', root, 'content-security-policy', built.csp)
    header('/', root, 'x-content-type-options', 'nosniff')
    header('/', root, 'referrer-policy', 'strict-origin-when-cross-origin')
    header('/', root, 'cross-origin-opener-policy', 'same-origin')
    header('/', root, 'permissions-policy', 'camera=(), microphone=(), geolocation=()')
    // Set on the zone, not in _headers, and never with includeSubDomains or preload (ADR 0020).
    header('/', root, 'strict-transport-security', 'max-age=31536000')
    header('/', root, 'cache-control', 'public, max-age=0, must-revalidate')
    if (root.body === undefined) findings.push('/: no body to scan')
    else {
      const allowed = scriptTags(built.dist)
      for (const tag of scriptTags(root.body)) {
        const at = allowed.indexOf(tag)
        if (at === -1) findings.push(`/: ${tag} is not in the built index.html`)
        else allowed.splice(at, 1)
      }
      for (const name of INJECTED) if (root.body.includes(name)) findings.push(`/: the HTML holds "${name}"`)
    }
  }

  const releases = get('/releases')
  if (releases) {
    if (releases.status < 300 || releases.status > 399) findings.push(`/releases: status is ${releases.status}, not a 3xx redirect`)
    else {
      const location = releases.headers.get('location')
      if (!location?.endsWith('/releases/'))
        findings.push(`/releases: location is ${location === null ? 'missing' : JSON.stringify(location)}, not one ending "/releases/"`)
    }
  }

  for (const [path, rule] of Object.entries(RULES)) {
    const r = get(path)
    if (!r) continue
    status(path, r, rule.status)
    for (const [name, want] of Object.entries(rule.headers ?? {})) header(path, r, name, want)
  }

  const css = [...responses.keys()].find(p => /^\/_astro\/[^/]+\.css$/.test(p))
  if (css === undefined) findings.push('/_astro/*.css: no response')
  else {
    const r = responses.get(css)!
    header(css, r, 'cache-control', 'public, max-age=31536000, immutable')
    const encoding = r.headers.get('content-encoding')
    if (encoding !== 'zstd' && encoding !== 'br')
      findings.push(`${css}: content-encoding is ${encoding === null ? 'missing' : JSON.stringify(encoding)}, not "zstd" or "br"`)
  }
  return findings
}

/** Runs curl (by name: curl.exe on Windows, curl on Linux) and fails on any transport error. */
function curl(args: string[]): string {
  const run = Bun.spawnSync(['curl', ...args], { stdout: 'pipe', stderr: 'pipe' })
  if (run.exitCode !== 0) throw new Error(`curl ${args.join(' ')} failed (${run.exitCode}): ${run.stderr.toString().trim()}`)
  return run.stdout.toString()
}

if (import.meta.main) {
  const base = Bun.argv[2] ?? origin
  const dist = join(import.meta.dir, '..', 'dist')
  const csp = /^ {2}Content-Security-Policy: (.+)$/m.exec(readFileSync(join(dist, '_headers'), 'utf8'))?.[1]
  if (csp === undefined) throw new Error('dist/_headers has no Content-Security-Policy line: run the build first')
  const stylesheet = readdirSync(join(dist, '_astro'))
    .filter(f => f.endsWith('.css'))
    .toSorted()[0]
  if (stylesheet === undefined) throw new Error('dist/_astro holds no .css file: run the build first')
  const url = (path: string) => new URL(path, base).href

  const responses = new Map<string, Answer>()
  for (const path of PATHS) responses.set(path, parseHead(curl(['-sSI', url(path)])))
  try {
    const body = join(tempDir('gf-deployed-'), 'index.html')
    responses.set('/', { ...parseHead(curl(['-sS', '-D', '-', '-o', body, url('/')])), body: readFileSync(body, 'utf8') })
  } finally {
    removeTemp()
  }
  const css = `/_astro/${stylesheet}`
  responses.set(css, parseHead(curl(['-sS', '-D', '-', '-o', devNull, '-H', 'Accept-Encoding: zstd, br', url(css)])))

  const findings = checkDeployed(responses, { csp, dist: readFileSync(join(dist, 'index.html'), 'utf8') })
  for (const finding of findings) console.log(finding)
  console.log(findings.length === 0 ? `${base}: every check passed` : `${base}: ${findings.length} finding(s)`)
  process.exit(findings.length === 0 ? 0 : 1)
}
