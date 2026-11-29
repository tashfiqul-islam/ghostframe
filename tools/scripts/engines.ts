// The engine range's checks (docs/decisions/0012-engine-range.md). The range lives in one place, plugin.json's
// `engines["claude-code"]`; the Claude Code version CI pins (ci.yml's CLAUDE_CODE_VERSION) must be inside it, and the
// README's Claude Code badge (its message and its alt text), its range ruler's alt text and each drawn ruler's aria-label
// must write the same range.
//
//   bun tools/scripts/engines.ts --check          the pin is inside the range and the README agrees (the gate runs this)
//   bun tools/scripts/engines.ts --report <ver>   says whether <ver> is inside, for the weekly canary's summary
//   bun tools/scripts/engines.ts --self-test      the checks catch what they should
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { inRange, parseRange, type Range } from '../../hooks/shared/range'

const root = join(import.meta.dirname, '..', '..')

/**
 * The manifest's range.
 * @param manifest plugin.json's text
 * @returns the range and its text
 */
export function rangeOf(manifest: string): { range: Range; text: string } {
  const m: unknown = JSON.parse(manifest)
  const engines = typeof m === 'object' && m !== null && 'engines' in m ? m.engines : undefined
  const text = typeof engines === 'object' && engines !== null && 'claude-code' in engines ? engines['claude-code'] : undefined

  if (typeof text !== 'string') throw new Error('plugin.json has no engines["claude-code"] range')

  return { range: parseRange(text), text }
}

/**
 * The version CI pins.
 * @param workflow ci.yml's text
 * @returns CLAUDE_CODE_VERSION's value
 */
export function pinnedOf(workflow: string): string {
  const m = /^ {2}CLAUDE_CODE_VERSION: (\S+)$/m.exec(workflow)

  if (m?.[1] === undefined) throw new Error('ci.yml pins no CLAUDE_CODE_VERSION')

  return m[1]
}

/**
 * Where a version sits against the manifest's range, as one line.
 * @param version a Claude Code version
 * @param manifest plugin.json's text
 * @returns whether it is inside, and the line that says so
 */
export function report(version: string, manifest: string): { isInside: boolean; line: string } {
  const { range, text } = rangeOf(manifest)
  const isInside = inRange(version, range)

  return {
    isInside,
    line: isInside
      ? `Claude Code ${version} is inside ghostframe's tested range (${text}).`
      : `Claude Code ${version} is outside ghostframe's tested range (${text}): ghostframe is dormant on it.`
  }
}

/**
 * The range as the README's badge alt text and SPEC box write it.
 * @param range the manifest's range
 * @returns `2.1.329 to 2.1.x` for `>=2.1.329 <2.2.0`
 */
export function factsRange(range: Range): string {
  const [major, minor, patch] = range.below

  if (patch !== 0 || minor === 0) throw new Error(`no README wording for a range below ${range.below.join('.')}: add one here`)

  return `${range.min.join('.')} to ${major}.${minor - 1}.x`
}

/**
 * The range ruler's sentence: the README's <img> alt text and each ruler SVG's aria-label.
 * @param range the manifest's range
 * @returns `ghostframe is tested with Claude Code 2.1.329 to 2.1.x and goes dormant outside that range`
 */
export function rangeAlt(range: Range): string {
  return `ghostframe is tested with Claude Code ${factsRange(range)} and goes dormant outside that range`
}

/** The ruler's sentence with its range captured, as the README's alt text and the SVGs' aria-label write it. */
const RULER = /ghostframe is tested with Claude Code (\d+\.\d+\.\d+ to \d+\.\d+\.x) and goes dormant outside that range/g

/**
 * Where the README's Claude Code range disagrees with the manifest's.
 * @param readme README.md's text
 * @param manifest plugin.json's text
 * @returns the problem, or undefined when every range the README writes matches
 */
export function readmeDrift(readme: string, manifest: string): string | undefined {
  const expected = factsRange(rangeOf(manifest).range)
  // The badge's message is `<floor> → <top>`, URL-encoded in a shields.io static badge path.
  const badges = [...readme.matchAll(/badge\/Claude_Code-(\d+\.\d+\.\d+)_%E2%86%92_(\d+\.\d+\.x)-/g)]
  const alts = [...readme.matchAll(/Claude Code versions (\d+\.\d+\.\d+ to \d+\.\d+\.x)/g)]
  const rulers = [...readme.matchAll(RULER)]

  if (badges.length === 0 || alts.length === 0) return `README.md has no Claude Code badge saying ${expected}`
  if (rulers.length === 0) return `README.md has no range ruler whose alt text says "${rangeAlt(rangeOf(manifest).range)}"`
  const written = [...badges.map(m => `${m[1]} to ${m[2]}`), ...alts.map(m => m[1]), ...rulers.map(m => m[1])]
  const wrong = written.find(w => w !== expected)

  return wrong === undefined ? undefined : `README.md says "Claude Code ${wrong}", plugin.json's range is "${expected}"`
}

/**
 * Where a drawn range ruler disagrees with the manifest's range. tools/scripts/readme-art.ts draws each ruler from
 * plugin.json and writes the range into its aria-label, so a ruler not drawn again after the range moves fails here.
 * @param svgs each ruler image's file name and text
 * @param manifest plugin.json's text
 * @returns the problem, or undefined when every ruler says the manifest's range
 */
export function svgDrift(svgs: readonly { name: string; text: string }[], manifest: string): string | undefined {
  const expected = factsRange(rangeOf(manifest).range)

  if (svgs.length === 0) return 'docs/assets/readme has no range ruler images'
  for (const { name, text } of svgs) {
    const said = [...text.matchAll(RULER)].map(m => m[1])

    if (said.length === 0) return `${name} has no aria-label with the tested range; draw it again with tools/scripts/readme-art.ts`
    const wrong = said.find(s => s !== expected)

    if (wrong !== undefined) return `${name} says "Claude Code ${wrong}", plugin.json's range is "${expected}"; draw it again with tools/scripts/readme-art.ts`
  }

  return undefined
}

const fail = (what: string): never => {
  throw new Error(`engines self-test: ${what}`)
}

const badge = (floor: string, top: string, alt = `${floor} to ${top}`): string =>
  `<img alt="Supported Claude Code versions ${alt}" src="https://img.shields.io/badge/Claude_Code-${floor}_%E2%86%92_${top}-D97757">`

const rulerImg = (range: string): string =>
  `<img alt="ghostframe is tested with Claude Code ${range} and goes dormant outside that range" src="docs/assets/readme/range-light.svg">`

/** A README with the badge and the range ruler's image, each overridable. */
const readmeWith = (b: string = badge('2.1.329', '2.1.x'), ruler: string = rulerImg('2.1.329 to 2.1.x')): string => `${b}
${ruler}
`

const rulerSvg = (range: string): string =>
  `<svg role="img" aria-label="ghostframe is tested with Claude Code ${range} and goes dormant outside that range"></svg>`

function selfTest(): void {
  const manifest = JSON.stringify({ engines: { 'claude-code': '>=2.1.329 <2.2.0' } })
  const { range } = rangeOf(manifest)

  if (!report('2.1.329', manifest).isInside || report('2.2.0', manifest).isInside) fail('the range is read wrong')
  if (pinnedOf('env:\n  CLAUDE_CODE_VERSION: 2.1.329\n') !== '2.1.329') fail('the pin is read wrong')
  if (rangeAlt(range) !== 'ghostframe is tested with Claude Code 2.1.329 to 2.1.x and goes dormant outside that range')
    fail('the ruler sentence is worded wrong')
  if (readmeDrift(readmeWith(), manifest) !== undefined) fail('a matching README failed')
  if (readmeDrift(readmeWith(badge('2.1.300', '2.1.x')), manifest) === undefined) fail('a stale badge floor passed')
  if (readmeDrift(readmeWith(badge('2.1.329', '2.2.x')), manifest) === undefined) fail('a stale badge ceiling passed')
  if (readmeDrift(readmeWith(badge('2.1.329', '2.1.x', '2.1.300 to 2.1.x')), manifest) === undefined) fail('a stale alt text passed')
  if (readmeDrift(readmeWith(undefined, rulerImg('2.1.300 to 2.1.x')), manifest) === undefined) fail("a stale ruler's alt text passed")
  if (readmeDrift(readmeWith('Claude Code 2.1.329 to 2.1.x'), manifest) === undefined) fail('a README without the badge passed')
  if (readmeDrift(readmeWith(undefined, '<img alt="Claude Code 2.1.329 to 2.1.x">'), manifest) === undefined) fail('a README without the ruler passed')
  if (svgDrift([{ name: 'range-dark.svg', text: rulerSvg('2.1.329 to 2.1.x') }], manifest) !== undefined) fail('a matching ruler image failed')
  if (svgDrift([{ name: 'range-dark.svg', text: rulerSvg('2.1.300 to 2.1.x') }], manifest) === undefined) fail('a ruler image drawn from a stale range passed')
  if (svgDrift([{ name: 'range-dark.svg', text: '<svg aria-hidden="true"></svg>' }], manifest) === undefined) fail('a ruler image with no range passed')
  if (svgDrift([], manifest) === undefined) fail('no ruler images passed')
  for (const broken of [JSON.stringify({}), JSON.stringify({ engines: { 'claude-code': '^2.1.0' } })]) {
    try {
      rangeOf(broken)
      fail(`a missing or loose range passed: ${broken}`)
    } catch (error: unknown) {
      if (String(error).includes('self-test')) throw error
    }
  }
  console.log('engines self-test: ok')
}

/**
 * A workflow's pinned Claude Code checksums, by variable.
 * @param workflow the workflow's text
 * @returns each CLAUDE_CODE_SHA256_* and its value
 */
const sumsOf = (workflow: string): Map<string, string> =>
  new Map([...workflow.matchAll(/^\s*(CLAUDE_CODE_SHA256_\w+):\s*([0-9a-f]{64})\s*$/gm)].map(m => [m[1] ?? '', m[2] ?? '']))

const [mode, version] = process.argv.slice(2)
const manifest = (): string => readFileSync(join(root, '.claude-plugin', 'plugin.json'), 'utf8')

if (!import.meta.main) {
  // Imported: tools/scripts/readme-art.ts draws the range ruler from rangeOf and rangeAlt, and runs no command here.
} else if (mode === '--self-test') {
  selfTest()
} else if (mode === '--check') {
  const workflows = join(root, '.github', 'workflows')
  const ci = readFileSync(join(workflows, 'ci.yml'), 'utf8')
  const pinned = pinnedOf(ci)
  const ciSums = sumsOf(ci)

  // ci.yml's pin is the one to bump; any other workflow that pins Claude Code (Performance, Benchmarks) must match it.
  for (const file of readdirSync(workflows).filter(f => f.endsWith('.yml') && f !== 'ci.yml')) {
    const text = readFileSync(join(workflows, file), 'utf8')

    if (!/^\s*CLAUDE_CODE_VERSION:/m.test(text)) continue
    const other = pinnedOf(text)
    const odd = [...sumsOf(text)].filter(([k, v]) => ciSums.get(k) !== v).map(([k]) => k)

    if (other !== pinned || odd.length > 0) {
      console.error(`engines: ${file} pins Claude Code ${other}${odd.length > 0 ? ` with ${odd.join(', ')}` : ''}, not ci.yml's ${pinned} and its checksums`)
      process.exit(1)
    }
  }
  const { isInside, line } = report(pinned, manifest())

  if (!isInside) {
    console.error(`engines: CI pins Claude Code ${pinned}, outside plugin.json's range. ${line}`)
    process.exit(1)
  }
  const art = join(root, 'docs', 'assets', 'readme')
  const rulers = readdirSync(art)
    .filter(f => /^range-.*\.svg$/.test(f))
    .map(name => ({ name, text: readFileSync(join(art, name), 'utf8') }))
  const drift = readmeDrift(readFileSync(join(root, 'README.md'), 'utf8'), manifest()) ?? svgDrift(rulers, manifest())

  if (drift !== undefined) {
    console.error(`engines: ${drift}`)
    process.exit(1)
  }
  console.log(`engines: ${line} README.md and its range ruler agree.`)
} else if (mode === '--report' && version !== undefined) {
  console.log(report(version, manifest()).line)
} else {
  console.error('usage: bun tools/scripts/engines.ts --check | --report <version> | --self-test')
  process.exit(2)
}
