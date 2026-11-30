// Facts: what the site states about ghostframe that the repository can prove. They are read from the files that own
// them, and the built pages are checked against them, so a wrong fact fails the build instead of shipping.
import { readFileSync } from 'node:fs'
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
}

const PLUGIN_JSON = '.claude-plugin/plugin.json'
// Only the shape; the facts below say which field is missing or wrong, by name.
const pluginJson = z.object({
  version: z.unknown().optional(),
  repository: z.unknown().optional(),
  license: z.unknown().optional(),
  engines: z.record(z.string(), z.unknown()).optional()
})
const range = /^>=(\d+\.\d+\.\d+) <(\d+\.\d+\.\d+)$/
const command = /(?:^|[\s`])(\/(?:plugin|ghostframe-[\w-]+)(?: [^\s`<]+)*)/gm
// statusline/render.ts: `const toneOf = (p: number): Tone => (p < 60 ? 'calm' : p < 85 ? 'warm' : 'hot')`
const STATUS_LINE = 'statusline/render.ts'
const toneRule = /const toneOf = \(p: number\): Tone => \(p < (\d+) \? 'calm' : p < (\d+) \? 'warm' : 'hot'\)/
const statusLineNeeds = /The third command adds the status line; it needs\s+([\s\S]+?),\s+nothing else does/
// A runtime the status line could need, named as a product (case-sensitive: "node" is a tree's, "bun" a roll's).
const runtime = /\b(?:Node\.js|Node|Bun|Deno)\b/g
const MARKED = 'status-line-needs'
const version = /\bv?(\d+\.\d+\.\d+)\b/g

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
  const commands = [...new Set([...readme.matchAll(command)].map(m => m[1]!))]
  if (commands.length === 0) throw new Error('fact "commands": README.md gives no install command')
  const installCommand = commands.find(c => c.startsWith('/plugin install '))
  if (!installCommand) throw new Error('fact "installCommand": README.md gives no /plugin install command')
  const needs = statusLineNeeds.exec(readme)
  if (!needs) throw new Error('fact "statusLineNeeds": README.md has no sentence "The third command adds the status line; it needs ..., nothing else does"')
  const tone = toneRule.exec(readFileSync(join(root, STATUS_LINE), 'utf8'))
  if (!tone) throw new Error(`fact "eyeThresholds": ${STATUS_LINE} has no toneOf of the form p < N ? calm : p < M ? warm : hot`)
  return {
    version: plugin.version,
    repository: plugin.repository,
    licence: plugin.license,
    claudeCode: { from: bounds[1]!, below: bounds[2]! },
    commands,
    installCommand,
    eyeThresholds: { busy: Number(tone[1]), hot: Number(tone[2]) },
    // The README links each runtime ([Bun](https://bun.sh)); the page shows the words.
    statusLineNeeds: needs[1]!.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ')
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
  // Quoted history (the release notes) may name the runtimes a change was about; the marked element stays held above.
  for (const [name] of pageText(html, { demo: 'skip', marked: 'skip', quoted: 'skip' }).matchAll(runtime))
    findings.push(`"${name}" names a runtime outside a data-fact="${MARKED}" element; the README says the status line needs "${facts.statusLineNeeds}"`)
  return findings
}
