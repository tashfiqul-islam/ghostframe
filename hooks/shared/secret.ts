// Secrets in text. A paste that looks like it holds one keeps the plain `[Pasted text #1 +N lines]` label (7.2), so a
// key never shows on screen or in a screenshot; and every secret found is replaced before anything is kept in the
// store, so no key reaches the plugin's file on disk. It errs towards catching: a false catch only hides a value.
//
// Every pattern here runs over whole tool outputs, so each stays linear: a match can only start where no character of
// its own run comes before it, and a name is matched as one run and judged afterwards, never by backtracking into it.

/** What a secret is replaced with. */
export const REDACTED = '[redacted]'

// Known key shapes: Anthropic, OpenAI, GitHub, AWS, Slack, GitLab, Google, Stripe, npm, Hugging Face, and JWTs.
const KEY_SHAPE = new RegExp(
  String.raw`(?<![\w-])(?:` +
    [
      String.raw`sk-(?:ant-|proj-)?[A-Za-z0-9_-]{16,}`,
      String.raw`gh[pousr]_[A-Za-z0-9]{20,}`,
      String.raw`github_pat_[A-Za-z0-9_]{20,}`,
      String.raw`(?:AKIA|ASIA)[A-Z0-9]{16}\b`,
      String.raw`xox[a-z]-[A-Za-z0-9-]{10,}`,
      String.raw`glpat-[A-Za-z0-9_-]{20,}`,
      String.raw`AIza[0-9A-Za-z_-]{35}`,
      String.raw`[rs]k_(?:live|test)_[0-9A-Za-z]{16,}`,
      String.raw`npm_[A-Za-z0-9]{36}`,
      String.raw`hf_[A-Za-z]{30,}`,
      String.raw`eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}`
    ].join('|') +
    ')',
  'g'
)

// A PEM block: keys and certificates alike (a paste); a private key's block is what is replaced.
const PEM = /-----BEGIN [A-Z0-9 ]+-----/
const PRIVATE_BEGIN = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/g
const PRIVATE_END = 'PRIVATE KEY-----'

// `NAME=value`, as an environment dump prints it: a whole upper-case name, judged after the match (`SECRET_NAME`), and
// a literal value of 6 or more characters (not `$NAME` or `${NAME}`). The value alone is replaced.
const ASSIGN = /(?<![\w$-])([A-Za-z_][A-Za-z0-9_]*)([ \t]*=[ \t]*["']?)([^\s"'$][^\s"']*)/g
const SECRET_NAME = /KEY|TOKEN|SECRET|PASSWORD|PASSWD|PWD|CREDENTIAL|AUTH(?!OR)/

// `name: "value"` or `name = 'value'` in JSON, YAML or code: a secret-sounding name and a quoted literal of 8 or more
// characters with no space (`const token = getToken()` and `"tokenCount": 12` are not literals).
const QUOTED = /(?<![\w.-])(["']?[\w.-]+["']?\s*[:=]\s*["'])([^"'\s]{8,})(?=["'])/g
const QUOTED_NAME = /api[_-]?key|secret|token|passw(?:or)?d|private[_-]?key|access[_-]?key|credential/i

/** A private key's block, each of its lines replaced whole. */
function withoutPrivateKeys(text: string): string {
  let out = ''
  let from = 0

  for (const m of text.matchAll(PRIVATE_BEGIN)) {
    if (m.index < from) continue
    const close = text.indexOf(PRIVATE_END, m.index + m[0].length)
    const to = close === -1 ? text.length : close + PRIVATE_END.length
    // The block's line start, looked for forward from the last block's end: each stretch of text is read once (a
    // `lastIndexOf` would read back to the text's start for every header on one long line).
    let start = from

    for (let nl = text.indexOf('\n', from); nl !== -1 && nl < m.index; nl = text.indexOf('\n', nl + 1)) start = nl + 1

    out += text.slice(from, start) + text.slice(start, to).replace(/[^\n]+/g, REDACTED)
    from = to
  }

  return from === 0 ? text : out + text.slice(from)
}

/**
 * The text with every secret found replaced by `[redacted]`: a known key shape, a private key's block, the value of a
 * secret-sounding `NAME=value`, and a secret-sounding name's quoted value. Lines stay lines: nothing replaced holds
 * a line break, or leaves one.
 * @param text the text
 * @returns the text, redacted; the same string when nothing was found
 */
export function redactSecrets(text: string): string {
  return withoutPrivateKeys(text)
    .replace(KEY_SHAPE, REDACTED)
    .replace(ASSIGN, (all, name: string, between: string, value: string) =>
      value.length >= 6 && value !== REDACTED && /^[A-Z0-9_]+$/.test(name) && SECRET_NAME.test(name) ? `${name}${between}${REDACTED}` : all
    )
    .replace(QUOTED, (all, before: string, value: string) => (value !== REDACTED && QUOTED_NAME.test(before) ? `${before}${REDACTED}` : all))
}

/**
 * Every string in a JSON value redacted (`redactSecrets`). A list of strings is redacted as one text, its lines
 * joined, so a private key's block across an output's rows is found whole. What holds no secret keeps its identity.
 * @param value the value
 * @returns the value, redacted; the same value when nothing was found
 */
export function redactDeep(value: unknown): unknown {
  if (typeof value === 'string') return redactSecrets(value)
  if (Array.isArray(value)) {
    if (value.length > 0 && value.every((v): v is string => typeof v === 'string')) {
      const joined = value.join('\n')
      const out = redactSecrets(joined)

      if (out === joined) return value
      const lines = out.split('\n')

      // A row that held a line break itself would split apart: then each row is redacted alone.
      return lines.length === value.length ? lines : value.map(redactSecrets)
    }
    const out = value.map(redactDeep)

    return out.some((v, i) => v !== value[i]) ? out : value
  }
  if (typeof value === 'object' && value !== null) {
    const entries = Object.entries(value)
    const out = entries.map(([k, v]) => [k, redactDeep(v)] as const)

    return out.some(([, v], i) => v !== entries[i]?.[1]) ? Object.fromEntries(out) : value
  }

  return value
}

// A long random string: 32 or more characters of the base64 and URL-safe alphabet, with upper case, lower case and a
// digit, at 4.3 bits a character or more. Hex alone tops out at 4 bits (git SHAs, SHA-256 sums, UUIDs never pass),
// and words and paths stay under it; 32 random base64 characters land near 4.6 to 4.9.
const TOKEN_RUN = /[A-Za-z0-9+/_=-]{32,}/g
const MIN_BITS = 4.3

/**
 * Shannon entropy of a string, in bits a character.
 * @param s the string
 * @returns its entropy
 */
function bitsPerChar(s: string): number {
  const counts = new Map<string, number>()

  for (const ch of s) counts.set(ch, (counts.get(ch) ?? 0) + 1)

  let bits = 0

  for (const n of counts.values()) bits -= (n / s.length) * Math.log2(n / s.length)

  return bits
}

const isRandom = (run: string): boolean => /[A-Z]/.test(run) && /[a-z]/.test(run) && /\d/.test(run) && bitsPerChar(run) >= MIN_BITS

/**
 * Whether a paste looks like it holds a secret: anything `redactSecrets` replaces, a PEM block, or a long random
 * string.
 * @param text the pasted text
 * @returns whether it does
 */
export function looksSecret(text: string): boolean {
  return redactSecrets(text) !== text || PEM.test(text) || (text.match(TOKEN_RUN) ?? []).some(isRandom)
}
