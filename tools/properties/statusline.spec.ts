// Properties of the status line's install (hooks/statusline/settings.ts): the command line names the script exactly,
// whatever its path holds, in a form both shells read the same unless it says it needs bash; and the settings.json
// edit sets the status line and leaves every other setting as it was.
import { describe, test } from 'bun:test'
import * as fc from 'fast-check'

import { commandOf, entryOf, needsBash, withStatusLine } from '../../hooks/statusline/settings'
import type { Runtime } from '../../hooks/statusline/settings'

// Either runtime install writes the command for.
const runtime = fc.constantFrom<Runtime>('bun', 'node')

/**
 * A POSIX shell's words for a command line made of plain words and quoted strings: '…' takes everything literally,
 * "…" too for what commandOf puts in it, and quoted parts next to each other join into one word.
 * @param line the command line
 * @returns its words, or undefined when a quote is left open
 */
function shellWords(line: string): string[] | undefined {
  const words: string[] = []
  let word: string | undefined
  let i = 0

  while (i < line.length) {
    const ch = line[i] ?? ''

    if (ch === ' ') {
      if (word !== undefined) words.push(word)
      word = undefined
      i++
    } else if (ch === "'" || ch === '"') {
      const close = line.indexOf(ch, i + 1)

      if (close < 0) return undefined
      word = (word ?? '') + line.slice(i + 1, close)
      i = close + 1
    } else if (ch === '\\') {
      word = (word ?? '') + (line[i + 1] ?? '')
      i += 2
    } else {
      word = (word ?? '') + ch
      i++
    }
  }
  if (word !== undefined) words.push(word)

  return words
}

// Any path, with the characters a home folder or a checkout name can hold, shell-special ones included.
const path = fc.string({ minLength: 1, maxLength: 40, unit: fc.constantFrom(...'abcXYZ019 /\\._-~\'"$`!&;|()*?#'.split('')) })

describe('the status line command', () => {
  test('names the script exactly, with forward slashes, whatever its path holds', () => {
    fc.assert(fc.property(path, runtime, (p, rt) => JSON.stringify(shellWords(commandOf(p, rt))) === JSON.stringify([rt, p.replaceAll('\\', '/')])))
  })

  test('PowerShell can run it unless it needs bash, and it needs bash only for a path with a quote and a special character', () => {
    fc.assert(
      fc.property(path, runtime, (p, rt) => {
        const line = commandOf(p, rt)

        return needsBash(line) === (p.includes("'") && /[$`"!]/.test(p))
      })
    )
  })

  test('in a form that is not bash-only, nothing in the path is left where a shell would expand it', () => {
    fc.assert(
      fc.property(path, runtime, (p, rt) => {
        const line = commandOf(p, rt)

        if (needsBash(line)) return true
        const quoted = line.slice(rt.length + 1)

        return (quoted.startsWith("'") && quoted.endsWith("'")) || (quoted.startsWith('"') && !/[$`"!]/.test(quoted.slice(1, -1)))
      })
    )
  })
})

// A user's settings.json: any keys and JSON values besides the status line.
const settings = fc.dictionary(
  fc.string({ minLength: 1, maxLength: 12 }).filter(k => k !== 'statusLine' && k !== '__proto__'),
  fc.jsonValue({ maxDepth: 2 }),
  { maxKeys: 6 }
)

describe('the settings.json edit', () => {
  test('sets the status line, and leaves every other setting as it was', () => {
    fc.assert(
      fc.property(settings, fc.integer({ min: 0, max: 4 }), path, (s, indent, p) => {
        const entry = entryOf(p, 'node')
        const after: unknown = JSON.parse(withStatusLine(JSON.stringify(s, null, indent), entry))

        if (typeof after !== 'object' || after === null) return false
        const rest = new Map(Object.entries(after))
        const statusLine: unknown = rest.get('statusLine')

        rest.delete('statusLine')

        return (
          JSON.stringify(statusLine) === JSON.stringify(entry) && JSON.stringify(Object.fromEntries(rest)) === JSON.stringify(JSON.parse(JSON.stringify(s)))
        )
      })
    )
  })

  test('removing it gives back the settings as they were', () => {
    fc.assert(
      fc.property(settings, path, (s, p) => {
        const before = JSON.stringify(s, null, 2)

        return JSON.stringify(JSON.parse(withStatusLine(withStatusLine(before, entryOf(p, 'bun')), null))) === JSON.stringify(JSON.parse(before))
      })
    )
  })
})
