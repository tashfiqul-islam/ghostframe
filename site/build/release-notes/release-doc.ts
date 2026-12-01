// A release doc (docs/development/releases/<version>.md): the human summary above a release's generated notes on its
// GitHub release (ADR 0034). The release notes take their prose from it: the summary, highlights, "Also in",
// requirements and known limits. Change rows come only from CHANGELOG.md (ADR 0019).

export interface ReleaseDoc {
  summary: string[]
  highlights: { title: string; text: string }[]
  also: { title: string; text: string; items: string[] }[]
  requirements: string[]
  limits: string[]
}

/** The parts of a doc the release notes read, by their `## ` heading. Install is a current fact (facts.commands). */
const parts = (version: string) => ({ highlights: 'Highlights', also: `Also in ${version}`, requirements: 'Requirements', limits: 'Known limits' })
const skipped = new Set(['Install'])

/** Paragraphs as one line each: soft-wrapped lines joined by a space. */
function paragraphs(lines: string[]): string[] {
  const out: string[] = []
  let current: string[] = []
  for (const line of [...lines, '']) {
    if (line.trim() === '') {
      if (current.length > 0) out.push(current.join(' '))
      current = []
    } else current.push(line.trim())
  }
  return out
}

/** A list's items, each with its continuation lines and nested items, as written (their indent kept). */
function listItems(lines: string[], file: string): { line: string; nested: string[] }[] {
  const items: { line: string; nested: string[] }[] = []
  for (const line of lines) {
    if (line.trim() === '') continue
    if (line.startsWith('- ')) items.push({ line: line.slice(2), nested: [] })
    else if (line.startsWith('  ')) {
      const item = items.at(-1)
      if (!item) throw new Error(`release doc ${file}: cannot read list line ${line}`)
      if (line.startsWith('  - ')) item.nested.push(line.slice(4))
      else if (item.nested.length > 0) item.nested[item.nested.length - 1] += ` ${line.trim()}`
      else item.line += ` ${line.trim()}`
    } else throw new Error(`release doc ${file}: cannot read list line ${line}`)
  }
  return items
}

/**
 * `**Title.** text` or `**Title**, text` as a title without its period and a text of its own: a text that ran on from
 * the title after a comma starts upper case; any other keeps its first letter (`ghostframe` stays lower case).
 */
function titled(line: string, file: string): { title: string; text: string } {
  const match = /^\*\*(.+?)\*\*(,?) ?(.*)$/.exec(line)
  if (!match) throw new Error(`release doc ${file}: no bold title in ${line}`)
  const text = match[3]!
  return { title: match[1]!.replace(/\.$/, ''), text: match[2] ? text.charAt(0).toUpperCase() + text.slice(1) : text }
}

/** The prose of the release doc `markdown` for `version`, read from `file`. Throws, naming the file, on a missing part. */
export function readReleaseDoc(markdown: string, version: string, file: string): ReleaseDoc {
  const lines = markdown.split('\n').map(l => l.trimEnd())
  if (lines[0] !== `# ghostframe ${version}`) throw new Error(`release doc ${file} is not headed "# ghostframe ${version}"`)
  // Each section's lines by its `## ` heading; '' holds the summary. A blockquote is a note to the maintainer.
  const sections = new Map<string, string[]>([['', []]])
  let current = sections.get('')!
  for (const line of lines.slice(1)) {
    if (line.startsWith('## ')) {
      current = []
      sections.set(line.slice(3), current)
    } else if (!line.startsWith('>')) current.push(line)
  }
  const names = parts(version)
  for (const name of sections.keys()) {
    if (name !== '' && !skipped.has(name) && !Object.values(names).includes(name)) throw new Error(`release doc ${file} has an unknown part "## ${name}"`)
  }
  const section = (name: string): string[] => {
    const found = sections.get(name)
    if (!found) throw new Error(`release doc ${file} has no "## ${name}"`)
    return found
  }
  return {
    summary: paragraphs(section('')),
    highlights: paragraphs(section(names.highlights))
      .filter(p => !p.startsWith('!['))
      .map(p => titled(p, file)),
    also: listItems(section(names.also), file).map(item => ({ ...titled(item.line, file), items: item.nested })),
    requirements: listItems(section(names.requirements), file).map(item => item.line),
    limits: listItems(section(names.limits), file).map(item => item.line)
  }
}

function escape(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

const inline = /\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)/g

/** Inline Markdown as HTML: bold, code spans and https links; everything else escaped. Throws on a link that is not https. */
export function inlineHtml(markdown: string): string {
  let html = ''
  let at = 0
  for (const match of markdown.matchAll(inline)) {
    html += escape(markdown.slice(at, match.index))
    const [, bold, code, label, href] = match
    if (bold !== undefined) html += `<strong>${inlineHtml(bold)}</strong>`
    else if (code !== undefined) html += `<code>${escape(code)}</code>`
    else {
      if (!href!.startsWith('https://')) throw new Error(`release doc link is not https: ${href}`)
      html += `<a href="${escape(href!)}">${inlineHtml(label!)}</a>`
    }
    at = match.index + match[0].length
  }
  return html + escape(markdown.slice(at))
}
