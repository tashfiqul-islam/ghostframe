// The release notes component rendered on its own, through Astro's container API: the built page always has the
// repository's changelog, so the states it does not have (no changelog outside CI) are rendered here from props.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { experimental_AstroContainer } from 'astro/container'
import { getViteConfig } from 'astro/config'
import { type ViteDevServer, createServer } from 'vite'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { type History, type ReleaseEntry, formatDay, readReleases } from '#build/release-notes/releases'
import { words } from '../content/words'

let vite: ViteDevServer
let render: (props: Record<string, unknown>) => Promise<string>

beforeAll(async () => {
  // Vite compiles the .astro file as Astro's own build does (astro.config.ts, through getViteConfig), with no server.
  const config = await getViteConfig({ server: { middlewareMode: true }, appType: 'custom' }, { logLevel: 'silent' })({ mode: 'test', command: 'serve' })
  vite = await createServer(config)
  const { default: ReleaseNotes } = await vite.ssrLoadModule('/src/release-notes/ReleaseNotes.astro')
  const container = await experimental_AstroContainer.create()
  render = props => container.renderToString(ReleaseNotes, { props })
}, 60_000)

// A release's history of one day with three commits.
const history = (from: string, to: string, date: string): History => ({ from, to, commits: 3, perDay: [{ date, count: 3, release: true }] })

afterAll(async () => {
  await vite.close()
})

describe('ReleaseNotes', () => {
  test('with no release, says so and shows no version frame, chips or road chart', async () => {
    const html = await render({ releases: [], start: { date: '2026-11-18', commit: '22234d3' } })
    expect(html).toContain(words.releaseNotes.empty)
    expect(html).not.toContain('data-version-frame')
    expect(html).not.toContain('data-filter=')
    expect(html).not.toContain('role="img"')
  })

  // Review Focus 2: a second release above 1.0.0, 1.1.0 tagged and latest, 1.0.0 an older tagged release.
  test('with two releases, marks 1.1.0 latest and dates 1.0.0 alone, each with its rail, the road on 1.0.0', async () => {
    const [second, first] = readReleases(readFileSync(join(import.meta.dir, '../../build/release-notes/fixtures/two-releases.md'), 'utf8'))
    const releases: ReleaseEntry[] = [
      { ...second!, state: { kind: 'latest', date: second!.date }, doc: null, history: history('v1.0.0', 'v1.1.0', '2026-12-05') },
      { ...first!, state: { kind: 'dated', date: first!.date }, doc: null, history: history('128622c', 'v1.0.0', '2026-11-28') }
    ]
    const html = await render({ releases, start: { date: '2026-11-18', commit: '22234d3' } })
    const article = (version: string) => {
      const at = html.indexOf(`<article id="v${version}"`)
      expect(at).toBeGreaterThan(-1)
      return html.slice(at, html.indexOf('</article>', at))
    }
    const latest = article('1.1.0')
    const older = article('1.0.0')
    expect(latest).toContain(words.releaseNotes.states.latest)
    expect(latest).toContain(formatDay('2026-12-05'))
    expect(older).not.toContain(words.releaseNotes.states.latest)
    expect(older).not.toContain(words.releaseNotes.states.untagged)
    expect(older).toContain(formatDay('2026-11-28'))
    expect(html.match(/data-release-rail/g)).toHaveLength(2)
    expect(older).toContain('data-group="internal"')
    expect(latest).not.toContain('data-group="internal"')
    expect(html.match(/data-road(?=[\s>])/g)).toHaveLength(1)
    expect(html).toContain(`${words.releaseNotes.road.title} 1.0.0`)
    // The install block on the newest only, the start of history on the oldest only.
    expect(latest).toContain('data-release-install')
    expect(older).not.toContain('data-release-install')
    expect(older).toContain('data-release-start')
    expect(latest).not.toContain('data-release-start')
  })

  // release-please writes `### ⚠ BREAKING CHANGES` for a `type!:` commit: its part's id, rail link, picker option,
  // section and chip all carry one slug, so no id holds a space and no link needs percent-encoding.
  test('keys a ⚠ BREAKING CHANGES group and a two-word group by one slug everywhere', async () => {
    const [second, first] = readReleases(readFileSync(join(import.meta.dir, '../../build/release-notes/fixtures/breaking.md'), 'utf8'))
    const releases: ReleaseEntry[] = [
      { ...second!, state: { kind: 'latest', date: second!.date }, doc: null, history: history('v1.0.0', 'v1.1.0', '2026-12-05') },
      { ...first!, state: { kind: 'dated', date: first!.date }, doc: null, history: history('128622c', 'v1.0.0', '2026-11-28') }
    ]
    const html = await render({ releases, start: { date: '2026-11-18', commit: '22234d3' } })
    const values = (attribute: string) => [...html.matchAll(new RegExp(`\\s${attribute}="([^"]*)"`, 'g'))].map(m => m[1]!)
    const ids = values('id')
    const fragments = [...values('href'), ...values('value')].filter(v => v.startsWith('#')).map(v => v.slice(1))
    for (const value of [...ids, ...fragments, ...values('data-part'), ...values('data-group'), ...values('data-filter')]) {
      expect(value).toMatch(/^[a-z0-9.-]+$/)
    }
    expect(ids).toContain('v1.1.0-breaking-changes')
    expect(ids).toContain('v1.1.0-bug-fixes')
    expect(values('data-filter')).toEqual(['all', 'breaking-changes', 'bug-fixes', 'features'])
    // Every in-page link lands on an id.
    for (const fragment of fragments) expect(ids).toContain(fragment)
    // A row with no scope draws none: no empty scope element, its sentence and commit as any row's.
    const rows = [...html.matchAll(/<li class="change"[^>]*>([\s\S]*?)<\/li>/g)].map(m => m[1]!)
    const scopeless = rows.filter(row => row.includes('drop the old install command') || row.includes('link working'))
    expect(scopeless).toHaveLength(2)
    for (const row of scopeless) {
      expect(row).not.toContain('data-scope')
      expect(row).toContain('data-commit')
    }
    expect(values('data-scope')).toEqual(['statusline', 'hooks', 'statusline'])
  })
})
