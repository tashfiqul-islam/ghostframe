// Every text colour the site's CSS sets, held to WCAG 1.4.3 against every ground it can sit on (4.5:1; the site sets
// no large text in a colour that needs the 3:1 floor). axe answers "incomplete" wherever text overlaps an image, a
// gradient or a fading section, so this reads the pairs from the source instead (fix wave item 8). A rule's text sits
// on its own background when it sets one, else on its file's grounds (the page's, unless GROUNDS names others); a
// surface that holds text another rule colours (a pressed button) is named in SURFACES_HOLDING.
import { describe, expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { readSiteTokens } from './tokens'

const site = join(import.meta.dir, '..', '..')
const tokens = readSiteTokens(site)

// The page's grounds: Obsidian, Abyss and the raised panel most text sits on.
const PAGE = ['--bg', '--bg-deep', '--surface-1']
// The demo terminal's and the Cockpit drawings' grounds: the page's plus the cards and diff rows text sits on.
const TERMINAL = [...PAGE, '--term-card', '--term-err-card', '--term-ok-card', '--term-diff-head', '--term-diff', '--term-diff-del', '--term-diff-add']

/** The grounds a file's text sits on, where they are more than the page's. */
const GROUNDS: Record<string, string[]> = {
  'src/demo/Terminal.astro': TERMINAL,
  'src/features/Features.astro': TERMINAL,
  // The release notes' highlights show the same crops.
  'src/release-notes/Highlight.astro': TERMINAL,
  // The demo's buttons and the 390 view switch: Carbon, and --line-2 while pressed (both set --text).
  'src/demo/Demo.astro': [...PAGE, '--surface-2'],
  'src/install/CommandBlock.astro': [...PAGE, '--surface-2'],
  'src/install/Install.astro': [...PAGE, '--surface-2'],
  'src/page/Tooltip.astro': [...PAGE, '--surface-2'],
  'src/status-line/Tile.astro': [...PAGE, '--surface-2', '--tile-busy', '--tile-hot']
}

/** Text that draws a picture, not words (WCAG 1.4.3's "incidental"): the terminals' box-drawing rules and bars. */
const DECORATIVE: Record<string, string[]> = {
  'src/demo/Terminal.astro': ['pre :global(.rule)', 'pre :global(.spine)', 'pre :global(.ok-bar)'],
  'src/features/Features.astro': ['pre :global(.rule)', 'pre :global(.spine)'],
  'src/release-notes/Highlight.astro': ['pre :global(.rule)', 'pre :global(.spine)'],
  // A change row's dot where it has no pull request (aria-hidden): a mark in an empty column, not a word.
  'src/release-notes/ChangeRow.astro': ['.none'],
  // The boot curtain's log leaders (aria-hidden): a row of dots typing toward "ok", drawn in --line-3 (Boot.dc.html).
  'src/motion/BootCurtain.astro': ['.dots']
}

/** Surfaces that only ever hold one text colour, set by another rule: the pressed demo button holds --text. */
const SURFACES_HOLDING: Record<string, string> = { "src/demo/Demo.astro .buttons [aria-pressed='true']": '--text' }

// The eye state's colour, whichever state the status line section's range sets.
const STATE = ['--calm', '--busy', '--hot']

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return entry.name === 'styles' ? [] : files(path)
    return /\.(astro|css)$/.test(entry.name) ? [path] : []
  })
}

/** The CSS a source file carries: a .css file's text, an .astro file's <style> elements (not is:inline data). */
function cssOf(path: string): string {
  const text = readFileSync(path, 'utf8')
  const css = path.endsWith('.css') ? text : [...text.matchAll(/<style>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('\n')
  return css.replace(/\/\*[\s\S]*?\*\//g, '')
}

type Rule = { file: string; selector: string; colour: string | undefined; ground: string | undefined }

function rules(css: string, file: string): Rule[] {
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
    file,
    selector: selector!.trim().replace(/\s+/g, ' '),
    colour: /(?<![\w-])color\s*:\s*var\((--[\w-]+)\)/.exec(body!)?.[1],
    ground: /(?<![\w-])background(?:-color)?\s*:\s*var\((--[\w-]+)\)\s*[;}]?/.exec(body!)?.[1]
  }))
}

function luminance(rrggbb: string): number {
  const channels = [1, 3, 5].map(i => parseInt(rrggbb.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!
}

/** A solid colour token's hex value, following var() references; anything else is an error here. */
function hex(token: string): string {
  const value = tokens.get(token)
  if (value === undefined) throw new Error(`${token} is not a token`)
  const ref = /^var\((--[\w-]+)\)$/.exec(value)
  if (ref) return hex(ref[1]!)
  if (!/^#[0-9a-f]{6}$/.test(value)) throw new Error(`${token} is ${value}, not a solid #rrggbb colour`)
  return value
}

function contrast(text: string, ground: string): number {
  const [hi, lo] = [luminance(hex(text)), luminance(hex(ground))].toSorted((a, b) => b - a)
  return (hi! + 0.05) / (lo! + 0.05)
}

const all = files(join(site, 'src')).flatMap(path => rules(cssOf(path), relative(site, path).replaceAll('\\', '/')))
const solid = (token: string) => /^#[0-9a-f]{6}$/.test(tokens.get(token) ?? '') || (tokens.get(token) ?? '').startsWith('var(')

describe('text contrast, from the source', () => {
  test('the formula: Bone on Obsidian is 16.5:1, the old unlit tab row (--line-2 on --surface-1) 1.3:1', () => {
    expect(contrast('--text', '--bg')).toBeCloseTo(16.5, 1)
    expect(contrast('--line-2', '--surface-1')).toBeCloseTo(1.3, 1)
  })

  test('every text colour reaches 4.5:1 on every ground it can sit on', () => {
    const failing: string[] = []
    for (const rule of all) {
      if (!rule.colour || DECORATIVE[rule.file]?.includes(rule.selector)) continue
      const colours = rule.colour === '--state' ? STATE : [rule.colour]
      const grounds = rule.ground && solid(rule.ground) ? [rule.ground] : (GROUNDS[rule.file] ?? PAGE)
      for (const colour of colours)
        for (const ground of grounds) {
          const ratio = contrast(colour, ground)
          if (ratio < 4.5) failing.push(`${rule.file} ${rule.selector}: ${colour} on ${ground} is ${ratio.toFixed(2)}:1`)
        }
    }
    expect(failing).toEqual([])
  })

  test('a surface that holds one colour set elsewhere (the pressed demo button) holds it at 4.5:1', () => {
    for (const [where, colour] of Object.entries(SURFACES_HOLDING)) {
      const rule = all.find(r => `${r.file} ${r.selector}` === where)
      if (!rule?.ground) throw new Error(`no rule paints ${where}`)
      expect(contrast(colour, rule.ground), where).toBeGreaterThanOrEqual(4.5)
    }
  })
})
