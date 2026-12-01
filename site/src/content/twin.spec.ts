import { describe, expect, test } from 'bun:test'
import { siteData } from '#build/site-data/site-data'
import { faq } from './faq'
import { landingMarkdown } from './twin'
import { words } from './words'

const { facts } = siteData()
const text = landingMarkdown(facts)
const long = (w: string | { text: string }) => (typeof w === 'string' ? w : w.text)

describe("the landing page's Markdown copy", () => {
  test("carries none of the boot curtain's story: its command, log or hex dump text", () => {
    for (const line of [words.boot.command, ...words.boot.lines.map(l => l.split('{')[0]!), words.boot.dump.split('{')[0]!.trim()])
      expect(text).not.toContain(line)
  })

  test('opens with the H1 and the description as a blockquote, as llms.txt does', () => {
    expect(text.split('\n').slice(0, 3)).toEqual(['# ghostframe', '', `> ${words.landing.description}`])
  })

  test("gives each section's heading as an H2, in the page's order", () => {
    const headings = [...text.matchAll(/^## (.+)$/gm)].map(m => m[1])
    expect(headings).toEqual(
      [
        words.anatomy.heading,
        words.features.heading,
        words.statusLine.heading,
        words.ghost.heading,
        words.install.heading,
        words.compatibility.heading,
        words.howItWorks.heading,
        words.privacy.heading,
        words.faq.heading
      ].map(h => h.join(' '))
    )
  })

  test("gives every README command as code, and what the status line needs in the README's words", () => {
    for (const command of facts.commands) expect(text).toContain(`\`${command}\``)
    expect(text).toContain(facts.statusLineNeeds)
    expect(text).toContain(`\`${facts.undoCommand}\``)
  })

  // Residual round 3: the upper bound is exclusive, so the twin says "below", as the page, the JSON-LD and llms.txt do.
  test('gives the Claude Code range with its exclusive bound as below', () => {
    const { from, below } = facts.claudeCode
    expect(text).toContain(`- Claude Code: ${from} to below ${below} · dormant outside it`)
  })

  test('states the privacy statement and every FAQ answer, with every slot filled', () => {
    expect(text).toContain(facts.privacy.statement)
    for (const { q } of faq) expect(text).toContain(`### ${long(q)}`)
    expect(text).not.toMatch(/\{\w+\}/)
  })
})
