// The release notes component rendered on its own, through Astro's container API: the built page always has the
// repository's changelog, so the states it does not have (no changelog outside CI) are rendered here from props.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { experimental_AstroContainer } from 'astro/container'
import { getViteConfig } from 'astro/config'
import { type ViteDevServer, createServer } from 'vite'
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
})
