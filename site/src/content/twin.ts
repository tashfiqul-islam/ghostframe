// The landing page as Markdown (/index.md, linked from the page with rel="alternate" and from llms.txt): the page's own
// words and facts in its section order, for an agent that reads text. The long wording throughout (the 1440 boards').
// The demo is left out: it is a scripted story, not a statement about ghostframe. The site checks read this file as a
// page, so a wrong fact, an unknown command or an internal name in it fails the build.
import type { Facts } from '#build/facts/facts'
import { compatibilityRows } from './compatibility'
import { faq } from './faq'
import { type Wording, words } from './words'

const long = (w: Wording): string => (typeof w === 'string' ? w : w.text)

/** `text` with each `{slot}` from `values`; a slot left unfilled throws, naming it. */
function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (_, slot: string) => {
    const value = values[slot]
    if (value === undefined) throw new Error(`the Markdown copy has no value for {${slot}} in "${text}"`)
    return String(value)
  })
}

/** A section: a blank line, its heading as an H2, a blank line, then its lines. */
const section = (heading: readonly string[], ...body: string[]): string[] => ['', `## ${heading.join(' ')}`, '', ...body]

export function landingMarkdown(facts: Facts): string {
  const { anatomy, features, statusLine, ghost, install, compatibility, howItWorks, privacy } = words
  const slots = {
    busy: facts.eyeThresholds.busy,
    hot: facts.eyeThresholds.hot,
    hotLast: facts.eyeThresholds.hot - 1,
    oneLine: facts.paneWidths.oneLine,
    full: facts.paneWidths.full,
    fullLast: facts.paneWidths.full - 1,
    paneDock: facts.paneDock.full,
    from: facts.claudeCode.from,
    below: facts.claudeCode.below,
    iconsOption: facts.iconsOption,
    undoCommand: `\`${facts.undoCommand}\``,
    runtime: facts.statusLineNeeds,
    depth: facts.colour.depth,
    fallback: facts.colour.fallback,
    // Fixed text, not a fact value: facts.colour.noColor (always true; readFacts throws on a README that drops the
    // sentence) says the status line honours the standard's variable, which has this one name (no-color.org), as
    // Install.astro words it.
    noColor: 'NO_COLOR'
  }
  const say = (w: Wording) => fill(long(w), slots)
  const plugin = facts.commands.slice(0, facts.commands.indexOf(facts.statusLineCommand))
  const shown = new Set([...plugin, facts.statusLineCommand, facts.undoCommand])
  const more = facts.commands.filter(c => !shown.has(c))
  return [
    '# ghostframe',
    '',
    `> ${words.landing.description}`,
    '',
    `${words.hero.heading.join(' ')} ${words.hero.lede}`,
    '',
    fill(words.twin.version, { version: facts.version, licence: facts.licence, repository: facts.repository }),
    ...section(anatomy.heading, anatomy.lede, '', ...anatomy.parts.map(p => `- **${p.name}**: ${say(p.text)}`)),
    ...section(features.heading, ...features.items.map(i => `- **${i.name}**: ${i.keys.map(say).join('; ')}`)),
    ...section(statusLine.heading, ...statusLine.thresholds.map(t => `- ${say(t.range)}%: ${say(t.text)}`)),
    ...section(ghost.heading, ...ghost.stages.map(s => `- **${s.name}**: ${s.art}, ${say(s.size)}`)),
    ...section(
      install.heading,
      `1. ${install.steps[0]}:`,
      ...plugin.map(c => `   - \`${c}\``),
      `2. ${install.steps[1]}: \`${facts.statusLineCommand}\` (${install.chain.join(', ')})`,
      `3. ${install.steps[2]}:`,
      ...install.tabs.map(t => `   - ${long(t.label)}: ${t.lines.map(l => say(l).replace(/\.$/, '')).join('; ')}`),
      '',
      `${install.needs}:`,
      '',
      `- ${install.claudeCode.key}: ${say(install.claudeCode.value)}`,
      `- ${words.twin.runtime}: ${facts.statusLineNeeds}, ${install.runtime}`,
      `- ${install.font.key}: ${say(install.font.value)}`,
      `- ${install.colour.key}: ${say(install.colour.value)}`,
      '',
      `${install.width}: ${install.widths.map(w => `${say(w.range)}, ${say(w.text)}`).join('; ')}.`,
      '',
      `${install.undo}: \`${facts.undoCommand}\` ${install.undoNote}.`,
      ...(more.length ? ['', `${words.twin.more}: ${more.map(c => `\`${c}\``).join(', ')}.`] : [])
    ),
    ...section(
      compatibility.heading,
      say(compatibility.lede),
      '',
      `| ${words.twin.columns.join(' | ')} |`,
      `|${words.twin.columns.map(() => ' --- ').join('|')}|`,
      ...compatibilityRows(facts.compatibility).map(r => `| ${long(r.label)} | ${r.mark} | ${say(r.note)} |`)
    ),
    ...section(
      howItWorks.heading,
      howItWorks.lede,
      '',
      ...howItWorks.paths.map((path, i) => `${i + 1}. ${path.map(n => `${say(n.name)} (${say(n.text)})`).join(' → ')}`)
    ),
    ...section(privacy.heading, facts.privacy.statement),
    ...section(words.faq.heading, ...faq.flatMap(({ q, a }) => [`### ${long(q)}`, '', say(a), '']))
  ]
    .join('\n')
    .replace(/\n+$/, '\n')
}
