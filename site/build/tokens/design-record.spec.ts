// DESIGN.md holds what tokens cannot say (intent, composition, behaviour, what is never allowed) and points to
// src/styles/tokens.css for every value. It never restates one, so it cannot drift from the file the browser reads.
import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readTokens } from './tokens'

const site = join(import.meta.dir, '..', '..')
const tokens = readTokens(readFileSync(join(site, 'src/styles/tokens.css'), 'utf8'))
const designMd = readFileSync(join(site, 'DESIGN.md'), 'utf8')
const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---/.exec(designMd)?.[1]
const prose = designMd.replace(/^---[\s\S]*?\r?\n---/, '')

// A token written with its value beside it, `--token` (value), the form the earlier record used.
const boundPair = /`--[\w-]+`\s*\([^)]*\)/g
const named = (markdown: string): string[] => [...new Set([...markdown.matchAll(/`(--[\w-]+)`/g)].map(([, token]) => token!))]

describe('DESIGN.md', () => {
  test("its frontmatter is Impeccable's name and description only; the tokens live in tokens.css", () => {
    expect(Object.keys(Bun.YAML.parse(frontmatter ?? '') ?? {})).toEqual(['name', 'description'])
  })

  test('restates no colour value', () => {
    expect(prose.match(/#[\da-f]{3,8}\b|rgba?\(/gi) ?? []).toEqual([])
  })

  test('writes no token with its value beside it', () => {
    expect(prose.match(boundPair) ?? []).toEqual([])
  })

  test('names only tokens tokens.css declares', () => {
    expect(named(prose).length).toBeGreaterThan(0)
    expect(named(prose).filter(token => !tokens.has(token))).toEqual([])
  })

  test('catches a token tokens.css does not declare, and a value beside a token', () => {
    expect(named('`--gold` and `--not-a-token`').filter(token => !tokens.has(token))).toEqual(['--not-a-token'])
    expect('`--type-hero` (60 px)'.match(boundPair)).toEqual(['`--type-hero` (60 px)'])
  })
})
