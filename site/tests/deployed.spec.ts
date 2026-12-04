// The deployed-site check's rules (tests/deployed.ts): a header block shaped as Cloudflare answers passes, and each rule
// broken alone gives exactly its one finding, naming the URL. The fixture holds `curl -I` blocks under `### <path>`.
import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { checkDeployed, parseHead, retryResolve, type CurlRun, type Responses } from './deployed'

const CSS = '/_astro/site.Ab12Cd34.css'
const BUILT_HTML = '<!doctype html><html><head><script type="module" src="/_astro/a.js"></script></head><body><script>1</script></body></html>'
const built = { csp: "default-src 'self'; script-src 'self' 'sha256-AAAA'", dist: BUILT_HTML }

function passing(): Map<string, { status: number; headers: Headers; body?: string }> {
  const text = readFileSync(join(import.meta.dir, 'fixtures', 'deployed', 'passing.txt'), 'utf8')
  const responses = new Map<string, { status: number; headers: Headers; body?: string }>()
  for (const section of text.split(/^### /m).slice(1)) {
    const at = section.indexOf('\n')
    responses.set(section.slice(0, at).trim(), parseHead(section.slice(at + 1)))
  }
  responses.get('/')!.body = BUILT_HTML
  return responses
}

/** The passing set with one response changed by `edit`. */
function broken(path: string, edit: (r: { status: number; headers: Headers; body?: string }) => void): Responses {
  const responses = passing()
  edit(responses.get(path)!)
  return responses
}

describe('parseHead', () => {
  test('reads the status and the headers of a CRLF block, names in any case', () => {
    const { status, headers } = parseHead('HTTP/2 200\r\nContent-Type: text/css\r\nCACHE-CONTROL: no-store\r\n\r\n')
    expect(status).toBe(200)
    expect(headers.get('content-type')).toBe('text/css')
    expect(headers.get('cache-control')).toBe('no-store')
  })

  test('skips an interim 1xx block and reads the final one', () => {
    const { status, headers } = parseHead('HTTP/1.1 100 Continue\r\n\r\nHTTP/1.1 200 OK\r\ncontent-type: text/html\r\n\r\n')
    expect(status).toBe(200)
    expect(headers.get('content-type')).toBe('text/html')
  })

  // The check never follows a redirect: were one followed, the first final answer (the 3xx) is the one judged.
  test('reads the first final block when curl prints several (a redirect followed)', () => {
    const { status, headers } = parseHead('HTTP/1.1 301 Moved Permanently\r\nLocation: /a/\r\n\r\nHTTP/1.1 200 OK\r\ncontent-type: text/html\r\n\r\n')
    expect(status).toBe(301)
    expect(headers.get('location')).toBe('/a/')
    expect(headers.get('content-type')).toBeNull()
  })

  test('fails on output with no status line', () => {
    expect(() => parseHead('curl: (7) Failed to connect')).toThrow('no HTTP status line')
  })
})

// A deploy that has just created the domain's DNS record can be checked before the name resolves: curl exits 6 then.
// Only that exit is retried; every other failure is a real answer and ends the run at once.
describe('retryResolve', () => {
  const run = (exitCode: number): CurlRun => ({ exitCode, stdout: exitCode === 0 ? 'HTTP/2 200\n\n' : '', stderr: exitCode === 0 ? '' : `curl: (${exitCode})` })

  /** A fake clock: `sleep` moves time forward, and the sleeps are kept. */
  function clock() {
    let at = 0
    const sleeps: number[] = []
    return {
      sleeps,
      now: () => at,
      sleep: (ms: number) => {
        sleeps.push(ms)
        at += ms
      }
    }
  }

  /** `retryResolve` over a script of exit codes (the last repeats), with the number of runs it made. */
  function over(exits: number[]) {
    const c = clock()
    let runs = 0
    const result = retryResolve(() => run(exits[Math.min(runs++, exits.length - 1)]!), c)
    return { result, runs, sleeps: c.sleeps }
  }

  test('runs once and returns when the name resolves at the first try', () => {
    const { result, runs, sleeps } = over([0])
    expect(result.exitCode).toBe(0)
    expect(runs).toBe(1)
    expect(sleeps).toEqual([])
  })

  test('retries exit 6 with a doubling backoff, and returns the first run that resolves', () => {
    const { result, runs, sleeps } = over([6, 6, 6, 0])
    expect(result.exitCode).toBe(0)
    expect(runs).toBe(4)
    expect(sleeps).toEqual([2000, 4000, 8000])
  })

  test('caps one wait at 30 seconds', () => {
    const { sleeps } = over([6, 6, 6, 6, 6, 6, 6, 0])
    expect(sleeps).toEqual([2000, 4000, 8000, 16000, 30000, 30000, 30000])
  })

  test('gives up after 3 minutes of waiting, returning the exit 6 for the caller to fail on', () => {
    const { result, sleeps } = over([6])
    expect(result.exitCode).toBe(6)
    expect(sleeps.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(180_000)
    expect(sleeps.reduce((a, b) => a + b, 0)).toBeGreaterThan(180_000 - 30_000)
  })

  test.each([7, 22, 28, 35, 60])('fails at once on curl exit %i, with no retry and no wait', code => {
    const { result, runs, sleeps } = over([code, 0])
    expect(result.exitCode).toBe(code)
    expect(runs).toBe(1)
    expect(sleeps).toEqual([])
  })

  test('fails at once on another exit after resolving errors', () => {
    const { result, runs, sleeps } = over([6, 28, 0])
    expect(result.exitCode).toBe(28)
    expect(runs).toBe(2)
    expect(sleeps).toEqual([2000])
  })
})

describe('checkDeployed', () => {
  test('finds nothing on the passing fixture', () => {
    expect(checkDeployed(passing(), built)).toEqual([])
  })

  test('names a URL with no response', () => {
    expect(checkDeployed(new Map([...passing()].filter(([p]) => p !== '/robots.txt')), built)).toEqual(['/robots.txt: no response'])
  })

  test('names a missing /_astro/*.css response', () => {
    expect(checkDeployed(new Map([...passing()].filter(([p]) => p !== CSS)), built)).toEqual(['/_astro/*.css: no response'])
  })

  describe('/', () => {
    test('status 200', () => {
      expect(
        checkDeployed(
          broken('/', r => (r.status = 500)),
          built
        )
      ).toEqual(['/: status is 500, not 200'])
    })

    test('text/html', () => {
      expect(
        checkDeployed(
          broken('/', r => r.headers.set('content-type', 'text/plain')),
          built
        )
      ).toEqual(['/: content-type is "text/plain", not "text/html"'])
    })

    test('the CSP equals the built _headers line', () => {
      expect(
        checkDeployed(
          broken('/', r => r.headers.set('content-security-policy', "default-src 'self'")),
          built
        )
      ).toEqual([`/: content-security-policy is "default-src 'self'", not "${built.csp}"`])
    })

    test.each([
      ['x-content-type-options', 'nosniff'],
      ['referrer-policy', 'strict-origin-when-cross-origin'],
      ['cross-origin-opener-policy', 'same-origin'],
      ['permissions-policy', 'camera=(), microphone=(), geolocation=()'],
      ['cache-control', 'public, max-age=0, must-revalidate']
    ])('%s: %s', (name, want) => {
      expect(
        checkDeployed(
          broken('/', r => r.headers.delete(name)),
          built
        )
      ).toEqual([`/: ${name} is missing, not "${want}"`])
    })

    test('HSTS is max-age=31536000 exactly, with no includeSubDomains or preload', () => {
      expect(
        checkDeployed(
          broken('/', r => r.headers.set('strict-transport-security', 'max-age=31536000; includeSubDomains; preload')),
          built
        )
      ).toEqual(['/: strict-transport-security is "max-age=31536000; includeSubDomains; preload", not "max-age=31536000"'])
      expect(
        checkDeployed(
          broken('/', r => r.headers.delete('strict-transport-security')),
          built
        )
      ).toEqual(['/: strict-transport-security is missing, not "max-age=31536000"'])
    })
  })

  describe('/releases', () => {
    test('a 3xx', () => {
      expect(
        checkDeployed(
          broken('/releases', r => (r.status = 200)),
          built
        )
      ).toEqual(['/releases: status is 200, not a 3xx redirect'])
    })

    test('whose Location ends /releases/', () => {
      expect(
        checkDeployed(
          broken('/releases', r => r.headers.set('location', '/')),
          built
        )
      ).toEqual(['/releases: location is "/", not one ending "/releases/"'])
    })

    test('an absolute Location passes', () => {
      expect(
        checkDeployed(
          broken('/releases', r => r.headers.set('location', 'https://site.example.org/releases/')),
          built
        )
      ).toEqual([])
    })

    test('a followed redirect (3xx, then 200) is judged on the 3xx', () => {
      const responses = passing()
      responses.set('/releases', parseHead('HTTP/2 307\nlocation: /releases/\n\nHTTP/2 200\ncontent-type: text/html; charset=utf-8\n\n'))
      expect(checkDeployed(responses, built)).toEqual([])
      responses.set('/releases', parseHead('HTTP/2 307\nlocation: /\n\nHTTP/2 200\nlocation: /releases/\n\n'))
      expect(checkDeployed(responses, built)).toEqual(['/releases: location is "/", not one ending "/releases/"'])
    })

    test('/releases/ answers 200', () => {
      expect(
        checkDeployed(
          broken('/releases/', r => (r.status = 404)),
          built
        )
      ).toEqual(['/releases/: status is 404, not 200'])
    })
  })

  describe.each(['/index.md', '/releases/index.md'])('%s', path => {
    test('200', () => {
      expect(
        checkDeployed(
          broken(path, r => (r.status = 404)),
          built
        )
      ).toEqual([`${path}: status is 404, not 200`])
    })

    test('text/markdown; charset=utf-8', () => {
      expect(
        checkDeployed(
          broken(path, r => r.headers.set('content-type', 'text/plain')),
          built
        )
      ).toEqual([`${path}: content-type is "text/plain", not "text/markdown; charset=utf-8"`])
    })
  })

  test.each([
    ['/llms.txt', 'text/plain; charset=utf-8'],
    ['/robots.txt', 'text/plain; charset=utf-8'],
    ['/sitemap.xml', 'application/xml'],
    ['/releases/feed.xml', 'application/atom+xml; charset=utf-8']
  ])('%s answers %s', (path, want) => {
    expect(
      checkDeployed(
        broken(path, r => r.headers.set('content-type', 'application/octet-stream')),
        built
      )
    ).toEqual([`${path}: content-type is "application/octet-stream", not "${want}"`])
  })

  describe('/does-not-exist/', () => {
    test('404', () => {
      expect(
        checkDeployed(
          broken('/does-not-exist/', r => (r.status = 200)),
          built
        )
      ).toEqual(['/does-not-exist/: status is 200, not 404'])
    })

    test('text/html', () => {
      expect(
        checkDeployed(
          broken('/does-not-exist/', r => r.headers.delete('content-type')),
          built
        )
      ).toEqual(['/does-not-exist/: content-type is missing, not "text/html"'])
    })
  })

  // html_handling auto-trailing-slash serves a file without its .html: /404.html redirects to /404 (Cloudflare's
  // html-handling docs, read 2026-12-02).
  describe('/404.html', () => {
    test('a 3xx', () => {
      expect(
        checkDeployed(
          broken('/404.html', r => (r.status = 200)),
          built
        )
      ).toEqual(['/404.html: status is 200, not a 3xx redirect'])
    })

    test('whose Location ends /404', () => {
      expect(
        checkDeployed(
          broken('/404.html', r => r.headers.set('location', '/404.html')),
          built
        )
      ).toEqual(['/404.html: location is "/404.html", not one ending "/404"'])
    })
  })

  test('/404 answers 200 as HTML', () => {
    expect(
      checkDeployed(
        broken('/404', r => (r.status = 404)),
        built
      )
    ).toEqual(['/404: status is 404, not 200'])
    expect(
      checkDeployed(
        broken('/404', r => r.headers.delete('content-type')),
        built
      )
    ).toEqual(['/404: content-type is missing, not "text/html"'])
  })

  test('/.well-known/ard.json answers 404', () => {
    expect(
      checkDeployed(
        broken('/.well-known/ard.json', r => (r.status = 200)),
        built
      )
    ).toEqual(['/.well-known/ard.json: status is 200, not 404'])
  })

  describe('/_astro/*.css', () => {
    // _headers rules apply to the 404 page too, so a missing stylesheet could still carry the year-long cache-control.
    test('200, as text/css', () => {
      expect(
        checkDeployed(
          broken(CSS, r => (r.status = 404)),
          built
        )
      ).toEqual([`${CSS}: status is 404, not 200`])
      expect(
        checkDeployed(
          broken(CSS, r => r.headers.set('content-type', 'text/html; charset=utf-8')),
          built
        )
      ).toEqual([`${CSS}: content-type is "text/html; charset=utf-8", not "text/css"`])
    })

    test('a year, immutable', () => {
      expect(
        checkDeployed(
          broken(CSS, r => r.headers.set('cache-control', 'public, max-age=0, must-revalidate')),
          built
        )
      ).toEqual([`${CSS}: cache-control is "public, max-age=0, must-revalidate", not "public, max-age=31536000, immutable"`])
    })

    test('zstd or br', () => {
      expect(
        checkDeployed(
          broken(CSS, r => r.headers.set('content-encoding', 'gzip')),
          built
        )
      ).toEqual([`${CSS}: content-encoding is "gzip", not "zstd" or "br"`])
      expect(
        checkDeployed(
          broken(CSS, r => r.headers.delete('content-encoding')),
          built
        )
      ).toEqual([`${CSS}: content-encoding is missing, not "zstd" or "br"`])
    })

    test('zstd passes', () => {
      expect(
        checkDeployed(
          broken(CSS, r => r.headers.set('content-encoding', 'zstd')),
          built
        )
      ).toEqual([])
    })
  })

  describe("/'s HTML", () => {
    test('a <script the build did not write', () => {
      const injected = '<script defer src="/cdn-cgi/scripts/5c5dd728/cloudflare-static/x.min.js"></script>'
      expect(
        checkDeployed(
          broken('/', r => (r.body = BUILT_HTML.replace('</body>', `${injected}</body>`))),
          built
        )
      ).toEqual(['/: <script defer src="/cdn-cgi/scripts/5c5dd728/cloudflare-static/x.min.js"> is not in the built index.html'])
    })

    test('a built script written twice counts as one too many', () => {
      expect(
        checkDeployed(
          broken('/', r => (r.body = BUILT_HTML.replace('</body>', '<script>2</script></body>'))),
          built
        )
      ).toEqual(['/: <script> is not in the built index.html'])
    })

    test.each(['cloudflareinsights', 'email-decode', 'rocket-loader'])('names %s anywhere in it', name => {
      expect(
        checkDeployed(
          broken('/', r => (r.body = BUILT_HTML.replace('</body>', `<!-- ${name} --></body>`))),
          built
        )
      ).toEqual([`/: the HTML holds "${name}"`])
    })

    test('names an injected script in any case', () => {
      expect(
        checkDeployed(
          broken('/', r => (r.body = BUILT_HTML.replace('</body>', '<!-- Rocket-Loader --></body>'))),
          built
        )
      ).toEqual(['/: the HTML holds "rocket-loader"'])
    })

    test('no body to scan', () => {
      expect(
        checkDeployed(
          broken('/', r => delete r.body),
          built
        )
      ).toEqual(['/: no body to scan'])
    })
  })
})
