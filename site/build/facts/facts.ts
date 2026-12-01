// Facts: what the site states about ghostframe that the repository can prove. They are read from the files that own
// them, and the built pages are checked against them, so a wrong fact fails the build instead of shipping.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'astro/zod'
import { pageCode, pageMarked, pageText } from '../page-text/page-text'

export interface Facts {
  version: string
  /** The https://github.com/ URL of the repository, from plugin.json. */
  repository: string
  licence: string
  claudeCode: { from: string; below: string }
  commands: string[]
  /** The README's /plugin install command: the one the landing page shows. */
  installCommand: string
  /** The usages (percent) where the eyes turn busy and hot. */
  eyeThresholds: { busy: number; hot: number }
  /** What the status line needs to run, as the README's sentence says it: "Bun", or "Bun or Node 22.3 or newer". */
  statusLineNeeds: string
  /** The README's command that adds the status line: the one the hero shows. */
  statusLineCommand: string
  /** The README's command that takes the status line out again. */
  undoCommand: string
  /** Below `oneLine` columns the status line prints one plain line (README); from `full` it draws the wide layout (render.ts). */
  paneWidths: { oneLine: number; full: number }
  /** Cockpit's pane docks from `full` columns in fullscreen, and from `afterCockpit` after `/cockpit` (README). */
  paneDock: { full: number; afterCockpit: number }
  colour: { depth: '24-bit'; fallback: 256; noColor: true }
  /** The name of the option that turns the status line's icons off, as the README writes it. */
  iconsOption: string
  /** The README's own sentence; readFacts also proves no file under hooks/ or statusline/ opens the network. */
  privacy: { statement: string }
  /** How far each surface in docs/guide/compatibility.md has been checked, with its Notes cell where the table has one. */
  compatibility: readonly { surface: string; mark: Mark; note?: string }[]
}

export type Mark = 'TESTED' | 'CI ONLY' | 'UNTESTED' | 'DOES NOT RUN'

const PLUGIN_JSON = '.claude-plugin/plugin.json'
// Only the shape; the facts below say which field is missing or wrong, by name.
const pluginJson = z.object({
  version: z.unknown().optional(),
  repository: z.unknown().optional(),
  license: z.unknown().optional(),
  engines: z.record(z.string(), z.unknown()).optional()
})
const range = /^>=(\d+\.\d+\.\d+) <(\d+\.\d+\.\d+)$/
const command = /(?:^|\s)(\/(?:plugin|ghostframe-[\w-]+)(?: [^\s<]+)*)/gm
// The README's code, in document order: a fenced block (one may open a numbered step, "1. ```text") or an inline span.
const code = /^[ \t]*(?:\d+\.[ \t]+)?```[^\n]*\n([\s\S]*?)^[ \t]*```|`([^`\n]+)`/gm
// A shell comment: a `#` at the start or after a space, to the end of the line.
const shellComment = /(?:^|\s)#.*$/gm
// statusline/render.ts: `const toneOf = (p: number): Tone => (p < 60 ? 'calm' : p < 85 ? 'warm' : 'hot')`
const STATUS_LINE = 'statusline/render.ts'
const toneRule = /const toneOf = \(p: number\): Tone => \(p < (\d+) \? 'calm' : p < (\d+) \? 'warm' : 'hot'\)/
const statusLineNeeds = /The third command adds the status line; it needs\s+([\s\S]+?),\s+nothing else does/
// A runtime the status line could need, named as a product (case-sensitive: "node" is a tree's, "bun" a roll's).
const runtime = /\b(?:Node\.js|Node|Bun|Deno)\b/g
const MARKED = 'status-line-needs'
const version = /\bv?(\d+\.\d+\.\d+)\b/g
const undo = /To uninstall, run `(\/[^`]+)`/
const twoRows = /The status line draws two rows from (\d+)\b/
const paneDocks = /The pane docks from (\d+) columns, or from (\d+) after `\/cockpit`/
const wideWidth = /^export const WIDE_W = (\d+)$/m
const colourRule = 'True colour is best; the status line falls back to 256 colours and honours `NO_COLOR`'
const iconsRule = /or turn \*\*([^*]+)\*\* off/
// The README's note: "> **Private by design.** <sentence> [The threat model →](...)", over blockquote lines.
const privacyNote = /\*\*Private by design\.\*\*\s+([^[]+?)\s*\[/
// What opens the network from TypeScript or JavaScript: fetch, XMLHttpRequest, a socket or server, an import of a
// network module, or a network tool started as a child process (spawn, exec or Bun's shell).
const NETWORK_TOOLS = '(?:curl|wget|gh|nc|ncat|ssh|scp|sftp|rsync|ftp|telnet)'
const network = new RegExp(
  [
    String.raw`\bfetch\s*\(`,
    String.raw`\bXMLHttpRequest\b`,
    String.raw`\bWebSocket\(`,
    String.raw`\bBun\.(?:connect|listen|serve|udpSocket)\(`,
    String.raw`(?:\bfrom|\bimport|\brequire)\s*\(?\s*['"](?:node:)?(?:http|https|http2|net|tls|dgram|undici)['"]`,
    String.raw`\b(?:spawn|spawnSync|exec|execSync|execFile|execFileSync|fork)\s*\(\s*\[?\s*['"\`]${NETWORK_TOOLS}\b`,
    String.raw`\$\`\s*${NETWORK_TOOLS}\b`
  ].join('|')
)
const SCANNED = ['hooks', 'statusline']
const COMPATIBILITY = 'docs/guide/compatibility.md'
// The guide's wording of how far a surface has been checked, by how the cell starts.
const marks: [RegExp, Mark][] = [
  [/^Tested live\b/, 'TESTED'],
  [/^In CI\b/, 'CI ONLY'],
  [/^Untested\b/, 'UNTESTED']
]
const agentTools = /ghostframe does not run in other agent tools such as ([^:]+):/

/** The first line under `hooks/` or `statusline/` that opens the network, as `path:line`, or undefined. */
function networkCall(root: string): string | undefined {
  for (const dir of SCANNED) {
    const paths = readdirSync(join(root, dir), { recursive: true, encoding: 'utf8' })
      .filter(p => /\.(?:tsx?|[cm]?js)$/.test(p))
      .toSorted()
    for (const path of paths) {
      const at = readFileSync(join(root, dir, path), 'utf8')
        .split('\n')
        .findIndex(line => network.test(line))
      if (at !== -1) return `${dir}/${path.replaceAll('\\', '/')}:${at + 1}`
    }
  }
  return undefined
}

/** The rows of the Markdown table under `## heading` in the compatibility guide, as cells, header and rule left out. */
function tableUnder(guide: string, heading: string): string[][] {
  const section = guide.split(/^## /m).find(s => s.startsWith(`${heading}\n`))
  const rows = (section ?? '').split('\n').filter(l => l.startsWith('|'))
  if (rows.length < 3) throw new Error(`fact "compatibility": ${COMPATIBILITY} has no table under "## ${heading}"`)
  return rows.slice(2).map(r =>
    r
      .split('|')
      .slice(1, -1)
      .map(c => c.trim())
  )
}

/** One mark for a row from the cells that say how far it has been checked; they must agree. */
function markOf(surface: string, cells: string[]): Mark {
  const found = [
    ...new Set(
      cells.map(cell => {
        const mark = marks.find(([wording]) => wording.test(cell))?.[1]
        if (!mark) throw new Error(`fact "compatibility": ${COMPATIBILITY} row "${surface}" says "${cell}", not Tested live, In CI or Untested`)
        return mark
      })
    )
  ]
  if (found.length > 1) throw new Error(`fact "compatibility": ${COMPATIBILITY} row "${surface}" marks ${found.join(' and ')}`)
  return found[0]!
}

/** The systems (every column checked) and the terminals (their Notes), then the agent tools it does not run in. */
function readCompatibility(root: string): Facts['compatibility'] {
  const guide = readFileSync(join(root, COMPATIBILITY), 'utf8')
  const systems = tableUnder(guide, 'Systems').map(([surface, ...cells]) => ({ surface: surface!, mark: markOf(surface!, cells) }))
  const terminals = tableUnder(guide, 'Terminals').map(cells => ({ surface: cells[0]!, mark: markOf(cells[0]!, [cells.at(-1)!]), note: cells.at(-1)! }))
  const tools = agentTools.exec(guide)
  if (!tools) throw new Error(`fact "compatibility": ${COMPATIBILITY} has no sentence "ghostframe does not run in other agent tools such as ...:"`)
  return [...systems, ...terminals, { surface: tools[1]!, mark: 'DOES NOT RUN' }]
}

/**
 * The release notes' install block: the README's commands up to the status line's, as the install section shows them
 * (the rest undo). The page and its Markdown copy both list these.
 */
export function installCommands({ commands, statusLineCommand }: Pick<Facts, 'commands' | 'statusLineCommand'>): string[] {
  const install = commands.slice(0, commands.indexOf(statusLineCommand) + 1)
  if (install.length === 0) throw new Error('fact "commands": README.md gives no status line command')
  return install
}

/** The facts of the repository at `root`. Throws a message naming the fact and the file that should hold it. */
export function readFacts(root: string): Facts {
  const plugin = pluginJson.parse(JSON.parse(readFileSync(join(root, PLUGIN_JSON), 'utf8')))
  if (typeof plugin.version !== 'string') throw new Error(`fact "version": ${PLUGIN_JSON} has no "version"`)
  const declared = plugin.engines?.['claude-code']
  const bounds = typeof declared === 'string' ? range.exec(declared) : null
  if (!bounds) throw new Error(`fact "claudeCode": ${PLUGIN_JSON} engines["claude-code"] is ${JSON.stringify(declared)}, not ">=x.y.z <x.y.z"`)
  if (typeof plugin.repository !== 'string') throw new Error(`fact "repository": ${PLUGIN_JSON} has no "repository"`)
  // The repository page itself: the site builds its Docs and release links on it, so no .git, path or slash after it.
  if (!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/.test(plugin.repository) || plugin.repository.endsWith('.git'))
    throw new Error(`fact "repository": ${PLUGIN_JSON} "repository" is ${JSON.stringify(plugin.repository)}, not https://github.com/<owner>/<repo>`)
  if (typeof plugin.license !== 'string') throw new Error(`fact "licence": ${PLUGIN_JSON} has no "license"`)
  const readme = readFileSync(join(root, 'README.md'), 'utf8')
  // Commands only from code, so prose and a shell comment ("# then /ghostframe-statusline install again") give none.
  const codeText = [...readme.matchAll(code)].map(m => (m[1] ?? m[2]!).replace(shellComment, ''))
  const commands = [...new Set(codeText.flatMap(c => [...c.matchAll(command)].map(m => m[1]!)))]
  if (commands.length === 0) throw new Error('fact "commands": README.md gives no install command')
  const installCommand = commands.find(c => c.startsWith('/plugin install '))
  if (!installCommand) throw new Error('fact "installCommand": README.md gives no /plugin install command')
  const needs = statusLineNeeds.exec(readme)
  if (!needs) throw new Error('fact "statusLineNeeds": README.md has no sentence "The third command adds the status line; it needs ..., nothing else does"')
  const renderer = readFileSync(join(root, STATUS_LINE), 'utf8')
  const tone = toneRule.exec(renderer)
  if (!tone) throw new Error(`fact "eyeThresholds": ${STATUS_LINE} has no toneOf of the form p < N ? calm : p < M ? warm : hot`)
  const statusLineCommand = commands.find(c => c === '/ghostframe-statusline install')
  if (!statusLineCommand) throw new Error('fact "statusLineCommand": README.md gives no /ghostframe-statusline install command')
  const undoCommand = undo.exec(readme)?.[1]
  if (!undoCommand) throw new Error('fact "undoCommand": README.md has no sentence "To uninstall, run `/...`"')
  const dock = paneDocks.exec(readme)
  if (!dock) throw new Error('fact "paneDock": README.md has no sentence "The pane docks from N columns, or from M after `/cockpit`"')
  const oneLine = twoRows.exec(readme)
  if (!oneLine) throw new Error('fact "paneWidths": README.md has no sentence "The status line draws two rows from N"')
  const full = wideWidth.exec(renderer)
  if (!full) throw new Error(`fact "paneWidths": ${STATUS_LINE} has no "export const WIDE_W = N"`)
  if (!readme.includes(colourRule)) throw new Error(`fact "colour": README.md has no sentence "${colourRule}"`)
  const icons = iconsRule.exec(readme)
  if (!icons) throw new Error('fact "iconsOption": README.md has no sentence "or turn **<option>** off"')
  // Blockquote lines joined into the one sentence.
  const statement = privacyNote.exec(readme)?.[1]?.replace(/\s*\n>\s*/g, ' ')
  if (!statement?.includes('makes no network requests'))
    throw new Error('fact "privacy": README.md has no "**Private by design.**" sentence saying it "makes no network requests"')
  const opens = networkCall(root)
  if (opens) throw new Error(`fact "privacy": ${opens} opens the network`)
  return {
    version: plugin.version,
    repository: plugin.repository,
    licence: plugin.license,
    claudeCode: { from: bounds[1]!, below: bounds[2]! },
    commands,
    installCommand,
    eyeThresholds: { busy: Number(tone[1]), hot: Number(tone[2]) },
    // The README links each runtime ([Bun](https://bun.sh)); the page shows the words.
    statusLineNeeds: needs[1]!.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' '),
    statusLineCommand,
    undoCommand,
    paneWidths: { oneLine: Number(oneLine[1]), full: Number(full[1]) },
    paneDock: { full: Number(dock[1]), afterCockpit: Number(dock[2]) },
    colour: { depth: '24-bit', fallback: 256, noColor: true },
    iconsOption: icons[1]!,
    privacy: { statement },
    compatibility: readCompatibility(root)
  }
}

/**
 * What on a built page is not a fact: a version the repository does not state, or a command the README does not
 * give. It reads the page as a reader would (build/page). `releaseVersions` adds the versions the changelog names.
 */
export function checkFacts(html: string, facts: Facts, releaseVersions: string[] = []): string[] {
  const known = [...new Set([facts.version, facts.claudeCode.from, facts.claudeCode.below, ...releaseVersions])]
  const findings: string[] = []
  for (const [, v] of pageText(html).matchAll(version)) if (!known.includes(v!)) findings.push(`version ${v} is not a fact (known: ${known.join(', ')})`)
  for (const c of pageCode(html)) if (c.startsWith('/') && !facts.commands.includes(c)) findings.push(`command "${c}" is not in the README`)
  for (const said of pageMarked(html, MARKED)) {
    if (said !== facts.statusLineNeeds) findings.push(`${MARKED} says "${said}", the README says "${facts.statusLineNeeds}"`)
  }
  for (const [name] of pageText(html, { demo: 'skip', marked: 'skip' }).matchAll(runtime))
    findings.push(`"${name}" names a runtime outside a data-fact="${MARKED}" element; the README says the status line needs "${facts.statusLineNeeds}"`)
  return findings
}
