// Site data: everything the site says about ghostframe, read from the repository once, under one set of rules. Pages,
// the feed and the post-build checks all read it here; nothing else opens a repository file.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { z } from 'astro/zod'
import { type Facts, readFacts } from '../facts/facts'
import { type Release, readReleases } from '../release-notes/releases'

/**
 * The repository paths the site reads; a folder stands for every file in it (the privacy fact scans hooks/ and
 * statusline/). The website's CI jobs run when any of them changes (a spec holds it).
 */
export const SITE_INPUTS = [
  '.claude-plugin/plugin.json',
  'README.md',
  'CHANGELOG.md',
  'docs/design/brand',
  'docs/guide/compatibility.md',
  'hooks',
  'statusline'
] as const

/** The brand files the site serves, by their path in docs/design/brand: the icons (no web manifest, which would name
 * icons the site does not serve), the mascot and its three states (calm, busy, hot), the lockup and wordmark, and the
 * two social cards (plan ruling 19). build/brand/copy.ts copies them unchanged. */
export const BRAND_FILES = [
  'icons/favicon-32.png',
  'icons/apple-touch-icon.png',
  'ghostframe-mascot.svg',
  'ghostframe-mascot-green.svg',
  'ghostframe-mascot-amber.svg',
  'ghostframe-mascot-red.svg',
  'ghostframe-lockup-dark.svg',
  'ghostframe-wordmark-white.svg',
  'social/og-image.png',
  'social/twitter-card.png'
] as const

export interface SiteData {
  facts: Facts
  releases: Release[]
  /** Each file in BRAND_FILES, by its path in docs/design/brand, with its bytes as exported. */
  brand: Map<string, Buffer>
}

/**
 * The site data of the repository at `repo`. Throws, naming the input, when one is missing or wrong. Main has no
 * CHANGELOG.md until release-please's first release; CI fetches it from the release branch (ci.yml). Outside CI (`CI`
 * unset) a missing one reads as no pending release, said in one line; in CI it stays required.
 */
export function readSiteData(repo: string, env: Record<string, string | undefined> = process.env): SiteData {
  const noChangelog = !env['CI'] && !existsSync(join(repo, 'CHANGELOG.md'))
  for (const input of SITE_INPUTS) {
    if (input === 'CHANGELOG.md' && noChangelog) continue
    if (!existsSync(join(repo, input))) throw new Error(`site input ${input} is missing`)
  }
  if (noChangelog) console.info('site data: CHANGELOG.md is missing, read as no pending release (outside CI only)')
  const brand = new Map<string, Buffer>()
  for (const path of BRAND_FILES) {
    const file = join(repo, 'docs', 'design', 'brand', path)
    if (!existsSync(file)) throw new Error(`brand file docs/design/brand/${path} is missing`)
    brand.set(path, readFileSync(file))
  }
  return { facts: readFacts(repo), releases: noChangelog ? [] : readReleases(readFileSync(join(repo, 'CHANGELOG.md'), 'utf8')), brand }
}

/**
 * The committer date (ISO 8601) of the last commit that touches any of `paths` in the repository at `repo`. Throws in a
 * shallow clone, whose dates are not the paths' own, when a path is missing, and when no commit touches them.
 */
export function lastChanged(repo: string, paths: readonly string[]): string {
  const git = (...args: string[]) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim()
  if (git('rev-parse', '--is-shallow-repository') === 'true') throw new Error('the repository is a shallow clone: fetch its full history (fetch-depth: 0)')
  // The same rule as SITE_INPUTS: an input that is not on disk is an error, never skipped.
  for (const path of paths) if (!existsSync(join(repo, path))) throw new Error(`${path} is not in the repository`)
  const date = git('log', '-1', '--format=%cI', '--', ...paths)
  if (date === '') throw new Error(`no commit touches ${paths.join(', ')}`)
  return date
}

let cached: SiteData | undefined

/**
 * The site's own content files, whose strings the font subsets must cover (build/fonts; plan ruling 8): the words,
 * the demo's session and the FAQ. Only the fonts task reads them through here, so it lists them as sources.
 */
export const GLYPH_INPUTS = ['site/src/content/words.ts', 'site/src/content/session.ts', 'site/src/content/faq.ts'] as const

/** The text of each GLYPH_INPUTS file in the repository at `repo`, in that order. Throws, naming the file, when one is missing. */
export function readGlyphInputs(repo: string): string[] {
  return GLYPH_INPUTS.map(input => {
    if (!existsSync(join(repo, input))) throw new Error(`glyph input ${input} is missing`)
    return readFileSync(join(repo, input), 'utf8')
  })
}

const misePins = z.object({ tools: z.object({ bun: z.string() }) })

/** The Bun version the repository's mise.toml pins, its one pin (package.json's engines.bun repeats it). */
export function readBunPin(repo: string): string {
  return misePins.parse(Bun.TOML.parse(readFileSync(join(repo, 'mise.toml'), 'utf8'))).tools.bun
}

/** The repository root: site/'s parent, since the build runs from site/. */
export function siteRepo(): string {
  // The build is bundled, so a module's own path says nothing about where site/ is; the working folder does.
  if (!existsSync(join(process.cwd(), 'astro.config.ts'))) throw new Error(`run the build from site/, not ${process.cwd()}`)
  return resolve(process.cwd(), '..')
}

/** The site data for the build. */
export function siteData(): SiteData {
  cached ??= readSiteData(siteRepo())
  return cached
}
