import { expect, test } from 'claude-code/testing'

import { looksSecret, redactDeep, redactSecrets } from '../../hooks/shared/secret'

// A paste that looks like it holds a secret keeps the plain label instead of a preview (7.2). The detector errs towards
// catching: a missed secret shows on screen, a false catch only hides a preview. Every value below is fake.
// Each fake key is built from pieces at run time: secret scanners (GitHub push protection) read the source text and
// block a whole key-shaped literal, fake or not, while the detector under test only ever sees the joined string.
const fake = (...pieces: string[]) => pieces.join('')
const CAUGHT: [string, string][] = [
  ['an Anthropic key', fake('ANTHROPIC_API_KEY is ', 'sk-', 'ant-', 'api03-', 'FAKE', '0'.repeat(28))],
  ['an OpenAI key', fake('key: ', 'sk-', 'proj-', 'FAKEabcdefghijklmnopqrstuvwx0123')],
  ['a GitHub token', fake('git remote set-url origin https://', 'ghp', '_', 'FAKEabcdefghijklmnopqrstuvwxyz0123', '@github.com/x/y')],
  ['a GitHub fine-grained token', fake('github', '_pat_', '11FAKE', '0'.repeat(16), '_abcdefghijklmnopqrstuvwxyz')],
  ['a GitHub OAuth token', fake('gho', '_', 'FAKEabcdefghijklmnopqrstuvwxyz0123')],
  ['an AWS access key id', fake('aws_access_key_id = ', 'AKIA', 'FAKE0000EXAMPLE1')],
  ['an AWS session key id', fake('ASIA', 'FAKE0000EXAMPLE2')],
  ['a Slack token', fake('SLACK=', 'xox', 'b-', '0'.repeat(10), '-', 'FAKE'.repeat(4))],
  ['a GitLab token', fake('glpat', '-', 'FAKEabcdefghij0123456789')],
  ['a Google API key', fake('AI', 'za', 'FAKE_abcdefghijklmnopqrstuvwxyz01234')],
  ['a Stripe key', fake('sk_', 'live_', 'FAKEabcdefghijklmnop0123')],
  ['an env assignment', 'DATABASE_PASSWORD=hunter2hunter2'],
  ['an exported token', 'export GITHUB_TOKEN="abc123def456"'],
  ['a KEY= line', 'STRIPE_SECRET_KEY=whatever-it-is'],
  ['a JSON key', '{ "api_key": "abcd1234efgh5678" }'],
  ['a YAML secret', 'client_secret: "p4ssw0rd-long-one"'],
  ['a quoted password in code', "const password = 'correct-horse-battery'"],
  ['a PEM block', fake('-----BEGIN OPENSSH ', 'PRIVATE KEY', '-----')],
  ['an RSA PEM block', fake('-----BEGIN RSA ', 'PRIVATE KEY', '-----')],
  ['a long random token', 'Authorization: Bearer Zx9Qm2LkP7vRt4Wn8Ys1Hd6Jf3Gb5Kc0'],
  ['a JWT', fake('ey', 'JhbGciOiJIUzI1NiJ9', '.', 'ey', 'JzdWIiOiJGQUtFIn0', '.', 'FAKEsignatureFAKEsignature0123')]
]

const PLAIN: [string, string][] = [
  ['ordinary code', 'const token = getToken(request)\nif (!token) throw new Error("no token")\nreturn token.slice(0, 8)'],
  ['a function on passwords', 'function hashPassword(password: string): string {\n  return bcrypt.hashSync(password, 10)\n}'],
  ['an env reference, not a value', 'export API_KEY=$API_KEY\nTOKEN=${TOKEN}'],
  ['a git log with SHAs', 'commit 58fef0a1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7\nAuthor: someone\n\n    fix(cockpit): name every Files row'],
  ['a full hex SHA-256', 'sha256: 30e2724e2aecb1bf5dc9f3130901afb71c5fa229051c190a6d7ad9aff6378d6d'],
  ['UUIDs in a log', '2026-11-28 13:03:51 request 7baa38c7-f204-40c6-beab-cee90f4c64b2 done in 12 ms'],
  ['ordinary JSON', '{ "id": "a1B2c3", "tokenCount": 1234, "name": "ghostframe", "keywords": ["cockpit", "tui"] }'],
  ['JSON with a token count', '{ "usage": { "input_tokens": 120, "output_tokens": 48 }, "stop_reason": "end_turn" }'],
  ['a stack trace', 'TypeError: Cannot read properties of undefined (reading "text")\n    at pasteShown (hooks/transcript/rows/turn.ts:90:12)'],
  ['a long camelCase name', 'export function drawTheTurnHeaderWithItsClockAndNumber(header: Header) {}'],
  ['a long path', 'D:/Projects/ghostframe-wt/paste-preview/tests/transcript/sites/prompt.paste.test.tsx'],
  ['a URL', 'https://github.com/tashfiqul-islam/ghostframe/actions/runs/12345678901/job/98765432101'],
  ['prose about keys', 'Press the key twice. The secret is to keep the password manager open.'],
  ['a markdown table', '| Option | Default |\n| ------ | ------- |\n| cockpit | on |']
]

for (const [what, text] of CAUGHT) {
  test(`caught: ${what}`, () => {
    expect(looksSecret(text)).toBe(true)
  })
}

for (const [what, text] of PLAIN) {
  test(`not caught: ${what}`, () => {
    expect(looksSecret(text)).toBe(false)
  })
}

// Before anything is kept in the store, every secret found is replaced (the store's file is on disk): the key alone,
// or the value alone of a secret-sounding assignment, so the line still says what it was.
const REDACTED: [string, string, string][] = [
  ['a GitHub fine-grained token', fake('push with ', 'github', '_pat_', '11FAKE', '0'.repeat(16), '_abcdefghijklmnopqrstuvwxyz'), 'push with [redacted]'],
  ...['ghp', 'gho', 'ghu', 'ghs', 'ghr'].map((p): [string, string, string] => [
    `a GitHub ${p}_ token`,
    fake(p, '_', 'FAKEabcdefghijklmnopqrstuvwxyz0123'),
    '[redacted]'
  ]),
  ['an Anthropic key', fake('key ', 'sk-', 'ant-', 'api03-', 'FAKE', '0'.repeat(28), ' set'), 'key [redacted] set'],
  ['an OpenAI key', fake('sk-', 'FAKEabcdefghijklmnopqrstuvwx0123'), '[redacted]'],
  ['an AWS access key', fake('id ', 'AKIA', 'FAKE0000EXAMPLE1'), 'id [redacted]'],
  ['an AWS session key', fake('ASIA', 'FAKE0000EXAMPLE2'), '[redacted]'],
  ['a Slack token', fake('xox', 'p-', '0'.repeat(10), '-', 'FAKE'.repeat(4)), '[redacted]'],
  [
    'a private key block, whole',
    fake('before\n-----BEGIN RSA ', 'PRIVATE KEY', '-----\nMIIEFAKEFAKE\nFAKEFAKE==\n-----END RSA ', 'PRIVATE KEY', '-----\nafter'),
    'before\n[redacted]\n[redacted]\n[redacted]\n[redacted]\nafter'
  ],
  ['a private key block cut short', fake('-----BEGIN ', 'PRIVATE KEY', '-----\nMIIEFAKE'), '[redacted]\n[redacted]'],
  [
    'an environment dump',
    'GITHUB_TOKEN=abc123def456\nDB_PASSWORD="hunter2hunter2"\nAPI_KEY=plainvalue\nBASIC_AUTH=user:pass1234\nCLIENT_SECRET=s3cr3tvalue\nPATH=/usr/bin\nGIT_AUTHOR_NAME=someone',
    'GITHUB_TOKEN=[redacted]\nDB_PASSWORD="[redacted]"\nAPI_KEY=[redacted]\nBASIC_AUTH=[redacted]\nCLIENT_SECRET=[redacted]\nPATH=/usr/bin\nGIT_AUTHOR_NAME=someone'
  ],
  ['a quoted secret in JSON', '{ "api_key": "abcd1234efgh5678" }', '{ "api_key": "[redacted]" }']
]

for (const [what, text, want] of REDACTED) {
  test(`redacted: ${what}`, () => {
    expect(redactSecrets(text)).toBe(want)
    expect(redactSecrets(want)).toBe(want)
  })
}

test('text with no secret is the same string, and a value with none keeps its identity', () => {
  for (const [, text] of PLAIN) expect(redactSecrets(text)).toBe(text)
  const record = { steps: [{ subject: 'ls' }], excerpt: ['a', 'b'], n: 3 }
  expect(redactDeep(record)).toBe(record)
  const rows = ['ok', fake('-----BEGIN ', 'PRIVATE KEY', '-----'), 'MIIEFAKE', fake('-----END ', 'PRIVATE KEY', '-----'), 'done']
  expect(redactDeep({ excerpt: rows })).toEqual({ excerpt: ['ok', '[redacted]', '[redacted]', '[redacted]', 'done'] })
})

test('redaction reads a long output in linear time, whatever its shape', () => {
  const n = 100_000
  const inputs = [
    `"${'a'.repeat(n)}`,
    `${'token'.repeat(n / 5)} =`,
    'KEY'.repeat(n / 3),
    `${'A_'.repeat(n / 2)}=`,
    `a: "${'x'.repeat(n)}`,
    '-'.repeat(n),
    fake('-----BEGIN ', 'PRIVATE KEY', '-----').repeat(n / 30),
    'eyJ-'.repeat(n / 4),
    'sk-'.repeat(n / 3)
  ]
  const slow = inputs.flatMap((text, i) => {
    const start = performance.now()

    redactSecrets(text)
    looksSecret(text)

    return performance.now() - start >= 200 ? [i] : []
  })

  expect(slow).toEqual([])
})
