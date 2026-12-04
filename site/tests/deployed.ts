// The deployed-site check (ADR 0020, stack.md Headers): `curl -sSI` on each URL the edge could get wrong, one GET on /
// for the injected-script scan, and one GET on a hashed stylesheet for its compression. checkDeployed holds the rules;
// deployed.spec.ts tests them.
// Usage: bun tests/deployed.ts [origin]. The origin defaults to src/site.ts's. Prints each finding; exits 1 on any.
// A first deploy creates the domain's DNS record seconds before this runs, so a name that does not resolve yet (curl
// exit 6) is retried with a backoff for up to 3 minutes (retryResolve); any other failure ends the run at once.
// shortcut: a certificate still pending on a first deploy (curl exit 35 or 60) is not retried; add it to retryResolve if
// that happens.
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

/** What `curl -sSI` (or `-D -`) prints, read: the first final block. An interim 1xx (100 Continue) is skipped, and the
 * check follows no redirect, so were one followed, the 3xx is the answer judged. */
export function parseHead(text: string): { status: number; headers: Headers } {
  const block = text
    .replace(/\r\n/g, '\n')
    .split(/\n\n+/)
    .find(b => /^HTTP\/\S+ (?!1\d\d)\d{3}/.test(b))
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
const CSS = 'text/css'
/** The content types compared by media type alone: wrangler adds `; charset=utf-8` to every text/* asset. */
const MEDIA_ONLY = new Set([HTML, CSS])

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
  '/404': { status: 200, headers: { 'content-type': HTML } },
  '/.well-known/ard.json': { status: 404 }
}

/** Each path that must redirect, and the end of its Location: html_handling auto-trailing-slash adds the slash to a
 * folder and drops .html from a file (Cloudflare's html-handling docs, read 2026-12-02). */
const REDIRECTS: Record<string, string> = { '/releases': '/releases/', '/404.html': '/404' }

/** Every path the check asks for, besides one /_astro/*.css the caller picks from dist/. */
export const PATHS = ['/', ...Object.keys(REDIRECTS), ...Object.keys(RULES)]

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
    const value = got !== null && MEDIA_ONLY.has(want) ? got.split(';')[0]!.trim() : got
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
      const lower = root.body.toLowerCase()
      for (const name of INJECTED) if (lower.includes(name)) findings.push(`/: the HTML holds "${name}"`)
    }
  }

  for (const [path, to] of Object.entries(REDIRECTS)) {
    const r = get(path)
    if (!r) continue
    if (r.status < 300 || r.status > 399) findings.push(`${path}: status is ${r.status}, not a 3xx redirect`)
    else {
      const location = r.headers.get('location')
      if (!location?.endsWith(to)) findings.push(`${path}: location is ${location === null ? 'missing' : JSON.stringify(location)}, not one ending "${to}"`)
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
    status(css, r, 200)
    header(css, r, 'content-type', CSS)
    header(css, r, 'cache-control', 'public, max-age=31536000, immutable')
    const encoding = r.headers.get('content-encoding')
    if (encoding !== 'zstd' && encoding !== 'br')
      findings.push(`${css}: content-encoding is ${encoding === null ? 'missing' : JSON.stringify(encoding)}, not "zstd" or "br"`)
  }
  return findings
}

export interface CurlRun {
  exitCode: number
  stdout: string
  stderr: string
}

/** curl's exit code when it could not resolve the host. */
const COULD_NOT_RESOLVE = 6
const RESOLVE_BUDGET_MS = 180_000
const FIRST_WAIT_MS = 2000
const LONGEST_WAIT_MS = 30_000

/**
 * Runs `run`, and while it fails with curl's "could not resolve host" runs it again after a wait that doubles from 2
 * seconds to 30, until another wait would pass 3 minutes in all. Returns the last run: the caller fails on any exit but 0.
 * Every other exit is returned at once, and `clock` is replaceable for the spec.
 */
export function retryResolve(
  run: () => CurlRun,
  clock: { now: () => number; sleep: (ms: number) => void } = { now: () => performance.now(), sleep: ms => Bun.sleepSync(ms) }
): CurlRun {
  const start = clock.now()
  let wait = FIRST_WAIT_MS
  for (;;) {
    const result = run()
    if (result.exitCode !== COULD_NOT_RESOLVE || clock.now() - start + wait > RESOLVE_BUDGET_MS) return result
    clock.sleep(wait)
    wait = Math.min(wait * 2, LONGEST_WAIT_MS)
  }
}

/** Runs curl (by name: curl.exe on Windows, curl on Linux) and fails on any transport error. Each request ends within
 * 30 seconds, so a stalled edge fails the job, not hangs it; a proxy's CONNECT reply is left out of the header blocks.
 * A name that does not resolve yet is retried (retryResolve). */
function curl(args: string[]): string {
  const run = retryResolve(() => {
    const spawned = Bun.spawnSync(['curl', '--max-time', '30', '--suppress-connect-headers', ...args], { stdout: 'pipe', stderr: 'pipe' })
    return { exitCode: spawned.exitCode, stdout: spawned.stdout.toString(), stderr: spawned.stderr.toString() }
  })
  if (run.exitCode !== 0) throw new Error(`curl ${args.join(' ')} failed (${run.exitCode}): ${run.stderr.trim()}`)
  return run.stdout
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
