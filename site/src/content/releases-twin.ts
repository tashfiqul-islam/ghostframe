// The release notes as Markdown (/releases/index.md, linked from the page with rel="alternate" and from llms.txt): each
// release in the page's order, for an agent that reads text. The release's words (CHANGELOG.md and its release doc) sit
// between a `<!-- quoted -->` line and a `<!-- /quoted -->` line, quoted history as the page's [data-quoted] is; the
// version, state, counts, range, install commands and start of history are what the site states now, outside it. The
// site checks read this file as a page (build/checks, textAsPage turns the markers into <div data-quoted>).
import type { Facts } from '#build/facts/facts'
import { QUOTED, UNQUOTED } from '#build/page-text/page-text'
import { type ReleaseEntry, formatDay, releaseNotesPage } from '#build/release-notes/releases'
import { words } from './words'

/** A part: a blank line, its heading as an H3, a blank line, then its lines; nothing when it has none. */
const part = (heading: string, lines: string[]): string[] => (lines.length > 0 ? ['', `### ${heading}`, '', ...lines] : [])
/** A highlight or an "Also in" row: its title in bold with the doc's full stop, then its text. */
const titled = (title: string, text: string): string => `- **${title}.**${text ? ` ${text}` : ''}`

export function releasesMarkdown(releases: ReleaseEntry[], facts: Facts, start: { date: string; commit: string }): string {
  const said = words.releaseNotes
  const { entry } = said
  const { notes } = releaseNotesPage(releases)
  // The install block shows the README's commands up to the status line's, as the page's does (Release.astro).
  const install = facts.commands.slice(0, facts.commands.indexOf(facts.statusLineCommand) + 1)
  if (install.length === 0) throw new Error('fact "commands": README.md gives no status line command')

  const body = releases.flatMap(({ version, state, doc, history, groups }, i) => {
    const status =
      state.kind === 'untagged' ? said.states.untagged : state.kind === 'latest' ? `${said.states.latest} · ${formatDay(state.date)}` : formatDay(state.date)
    return [
      '',
      `## ${version} · ${status}`,
      '',
      `${history.commits} ${said.commits} · ${notes[i]!} ${said.notes} · ${entry.compare} ${history.from}..${history.to}`,
      '',
      QUOTED,
      ...(doc ? doc.summary.flatMap(p => ['', p]) : []),
      ...part(entry.highlights, doc?.highlights.map(h => titled(h.title, h.text)) ?? []),
      ...part(`${entry.also} ${version}`, doc?.also.flatMap(a => [titled(a.title, a.text), ...a.items.map(item => `  - ${item}`)]) ?? []),
      ...groups.flatMap(g =>
        part(
          g.name,
          g.changes.map(c => `- **${c.scope}:** ${c.text} (${c.pullRequest === null ? '' : `#${c.pullRequest}, `}${c.commit})`)
        )
      ),
      ...part(entry.requirements, doc?.requirements.map(r => `- ${r}`) ?? []),
      ...part(entry.limits, doc?.limits.map(l => `- ${l}`) ?? []),
      '',
      UNQUOTED,
      ...(i === 0
        ? part(
            entry.install,
            install.map(c => `- \`${c}\``)
          )
        : []),
      ...(i === releases.length - 1 ? ['', `${entry.start} · ${formatDay(start.date)} · ${start.commit}`] : [])
    ]
  })

  return [`# ${said.feed}`, '', `> ${said.description}`, ...(releases.length > 0 ? body : ['', said.empty]), ''].join('\n')
}
