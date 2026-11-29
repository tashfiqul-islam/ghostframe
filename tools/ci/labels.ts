// The PR labeller (docs/development/ci.md, "Labels"): the labels a pull request should carry, at most four (its type,
// scope and size, and a risk label only when one applies), worked out from its title and its files, and the change from
// the labels it has. The label set is `.github/labels.yml`; the title is read by commitlint's own parser and config
// (tools/commitlint.config.ts), so it is not written twice. The labeller adds and removes only the labels of the file's
// groups and of its retired ones: any other label, set by hand or by a bot, is never touched. A bot's pull request
// (release-please, Dependabot) gets none of its labels.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import load from '@commitlint/load'
import { parse } from '@commitlint/parse'

/** One label, as the file and GitHub's API spell it. */
export type Label = { name: string; color: string; description: string }

/** A group of labels: the prefixes that mark a label as the group's, and its labels. */
export type Group = { prefixes: string[]; labels: Label[] }

export const GROUP_IDS = ['type', 'scope', 'size', 'risk'] as const
export type GroupId = (typeof GROUP_IDS)[number]

/** `.github/labels.yml`, read and checked. */
export type LabelConfig = {
  groups: Record<GroupId, Group>
  /** The prefixes of groups that are gone: their labels are deleted and taken off. */
  retired: string[]
  /** Labels a bot owns (release-please's): synced, never deleted, never added or removed by the labeller. */
  bot: Label[]
  size: { thresholds: { label: string; below?: number }[]; exclude: string[] }
  maintainer: { paths: string[] }
}

/** A title as commitlint reads it: its type and scope (null when it has none), and whether a "!" marks it breaking. */
export type Title = { type: string | null; scope: string | null; isBreaking: boolean }

/** What the labeller reads of a pull request: its title, files and body, and whether a bot opened it. */
export type PullRequest = { title: Title; files: { path: string; additions: number; deletions: number }[]; body: string; isBot: boolean }

/** The PR template's Merge Danger door, when it says one-way (`**Door:** one-way`); its placeholder is not one. */
const ONE_WAY = /^\s*\*{0,2}Door:\*{0,2}\s*one-way\b/im

const REPO = join(import.meta.dirname, '..', '..')

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
/** A commitlint rule's list (`[level, 'always', [...]]`), or none. */
const listOf = (rule: unknown): string[] => (Array.isArray(rule) && Array.isArray(rule[2]) ? rule[2].filter((x): x is string => typeof x === 'string') : [])

/** A problem when two lists of labels differ, ignoring order. */
const sameLabels = (what: string, got: readonly string[], want: readonly string[]): string[] =>
  JSON.stringify(got.toSorted()) === JSON.stringify(want.toSorted())
    ? []
    : [`labels.yml: the ${what} labels are ${got.join(', ')}; they should be ${want.join(', ')}`]

const stringsOf = (v: unknown, what: string): string[] => {
  if (!Array.isArray(v) || !v.every((x): x is string => typeof x === 'string')) throw new Error(`labels.yml: ${what} is not a list of strings`)

  return v
}

/**
 * The label set, read from `.github/labels.yml` and checked field by field.
 * @param text the file's text; the repository's file when not given
 * @returns the config
 */
export function labelConfigOf(text: string = readFileSync(join(REPO, '.github', 'labels.yml'), 'utf8')): LabelConfig {
  const raw: unknown = Bun.YAML.parse(text)
  const groupsRaw = isRecord(raw) ? raw['groups'] : undefined

  if (!isRecord(raw) || !isRecord(groupsRaw)) throw new Error('labels.yml: no groups')
  const labelsOf = (list: unknown[], id: string): Label[] =>
    list.map((l: unknown): Label => {
      const name = isRecord(l) ? l['name'] : undefined
      const color = isRecord(l) ? l['color'] : undefined
      const description = isRecord(l) ? l['description'] : undefined

      if (
        typeof name !== 'string' ||
        typeof color !== 'string' ||
        !/^[0-9a-f]{6}$/.test(color) ||
        typeof description !== 'string' ||
        description.length > 100
      ) {
        throw new Error(`labels.yml: a label of ${id} needs a name, a six-digit lowercase hex colour and a description of 100 characters at most`)
      }

      return { name, color, description }
    })
  const groupOf = (id: GroupId): Group => {
    const g = groupsRaw[id]

    if (!isRecord(g) || !Array.isArray(g['labels'])) throw new Error(`labels.yml: group ${id} has no labels`)

    return { prefixes: stringsOf(g['prefixes'], `${id}.prefixes`), labels: labelsOf(g['labels'], id) }
  }
  const groups: Record<GroupId, Group> = { type: groupOf('type'), scope: groupOf('scope'), size: groupOf('size'), risk: groupOf('risk') }
  const size = raw['size']
  const maintainer = raw['maintainer']
  const retired = raw['retired']
  const bot = raw['bot']

  if (!isRecord(size) || !Array.isArray(size['thresholds']) || !isRecord(maintainer) || !isRecord(retired) || !isRecord(bot) || !Array.isArray(bot['labels'])) {
    throw new Error('labels.yml: size, maintainer, retired or bot is missing')
  }
  const thresholds = size['thresholds'].map((t: unknown) => {
    const label = isRecord(t) ? t['label'] : undefined
    const below = isRecord(t) ? t['below'] : undefined

    if (typeof label !== 'string' || (below !== undefined && typeof below !== 'number'))
      throw new Error('labels.yml: a size threshold needs a label and a number')

    return below === undefined ? { label } : { label, below }
  })

  return {
    groups,
    retired: stringsOf(retired['prefixes'], 'retired.prefixes'),
    bot: labelsOf(bot['labels'], 'bot'),
    size: { thresholds, exclude: stringsOf(size['exclude'], 'size.exclude') },
    maintainer: { paths: stringsOf(maintainer['paths'], 'maintainer.paths') }
  }
}

/**
 * A title as commitlint reads it, with the repository's config and parser.
 * @param title the pull request's title
 * @returns its type, scope and whether it is marked breaking
 */
export async function titleOf(title: string): Promise<Title> {
  const config = await load({}, { cwd: join(REPO, 'tools'), file: 'commitlint.config.ts' })
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- commitlint's loader types the preset's parser options as unknown; they are its parser's own
  const parsed = await parse(title, undefined, config.parserPreset?.parserOpts as Parameters<typeof parse>[2])

  return { type: parsed['type'] ?? null, scope: parsed['scope'] ?? null, isBreaking: parsed.notes.some(n => n.title === 'BREAKING CHANGE') }
}

/**
 * The types and scopes commitlint allows, from its config: what the type and scope labels must be.
 * @returns both lists
 */
export async function commitlintEnums(): Promise<{ types: string[]; scopes: string[] }> {
  const config = await load({}, { cwd: join(REPO, 'tools'), file: 'commitlint.config.ts' })

  return { types: listOf(config.rules['type-enum']), scopes: listOf(config.rules['scope-enum']) }
}

/**
 * The lines a pull request changes, its excluded files (lockfiles, generated files) left out.
 * @param pr the pull request's files
 * @param exclude the globs left out
 * @returns the lines added and removed
 */
export function linesOf(pr: Pick<PullRequest, 'files'>, exclude: readonly string[]): number {
  const globs = exclude.map(g => new Bun.Glob(g))

  return pr.files.filter(f => !globs.some(g => g.match(f.path))).reduce((sum, f) => sum + f.additions + f.deletions, 0)
}

/**
 * The labels a pull request should carry, from its title, files and body: its type, scope and size, and its risk
 * labels. A bot's pull request carries none, so labelling it takes off any it has.
 * @param pr the pull request
 * @param config the label set
 * @returns the labels, by name
 */
export function labelsFor(pr: PullRequest, config: LabelConfig): string[] {
  if (pr.isBot) return []
  const known = new Set(GROUP_IDS.flatMap(id => config.groups[id].labels.map(l => l.name)))
  const lines = linesOf(pr, config.size.exclude)
  const size = config.size.thresholds.find(t => t.below === undefined || lines < t.below)?.label
  const paths = config.maintainer.paths.map(p => new Bun.Glob(p))
  const isMaintainers = pr.files.some(f => paths.some(g => g.match(f.path))) || ONE_WAY.test(pr.body)
  // One scope label: the title's first scope, so a scope list (`a,b`) never adds more.
  const scope = pr.title.scope?.split(/[,/]/)[0]?.trim()
  const wanted = [
    ...(pr.title.type === null ? [] : [`type: ${pr.title.type}`]),
    ...(scope === undefined || scope === '' ? [] : [`scope: ${scope}`]),
    ...(size === undefined ? [] : [size]),
    ...(pr.title.isBreaking ? ['breaking'] : []),
    ...(isMaintainers ? ['needs: maintainer'] : [])
  ]

  // A label the file does not list (a scope commitlint refuses) is left off, not made up.
  return [...new Set(wanted)].filter(l => known.has(l))
}

/**
 * The change from the labels a pull request has to the ones it should: only labels the file lists, or of a retired
 * group, are added or removed, so a label set by hand or by a bot stays.
 * @param has the labels it has
 * @param wanted the labels it should carry (`labelsFor`)
 * @param config the label set
 * @returns the labels to add and to remove
 */
export function labelChange(has: readonly string[], wanted: readonly string[], config: LabelConfig): { add: string[]; remove: string[] } {
  const managed = new Set(GROUP_IDS.flatMap(id => config.groups[id].labels.map(l => l.name)))

  const isRetired = (l: string): boolean => config.retired.some(p => l.startsWith(p))

  return { add: wanted.filter(l => !has.includes(l)), remove: has.filter(l => (managed.has(l) || isRetired(l)) && !wanted.includes(l)) }
}

/** Whether a label belongs to a managed group (one the file lists, or one with a group's prefix) or a retired one. */
const isGroups = (name: string, config: LabelConfig): boolean =>
  config.retired.some(p => name.startsWith(p)) ||
  GROUP_IDS.some(id => config.groups[id].labels.some(l => l.name === name) || config.groups[id].prefixes.some(p => name.startsWith(p)))

/**
 * The repo's labels made to match the file: each listed label (a bot's too) created or updated, and each label of a
 * managed group the file no longer lists deleted. A bot's label is never deleted; a label in no group is never touched.
 * @param repo the labels the repository has
 * @param config the label set
 * @returns what to create, update and delete
 */
export function labelSync(repo: readonly Label[], config: LabelConfig): { create: Label[]; update: Label[]; remove: string[] } {
  const listed = [...GROUP_IDS.flatMap(id => config.groups[id].labels), ...config.bot]
  const byName = new Map(repo.map(l => [l.name, l]))

  return {
    create: listed.filter(l => !byName.has(l.name)),
    update: listed.filter(l => {
      const had = byName.get(l.name)

      return had !== undefined && (had.color.toLowerCase() !== l.color || had.description !== l.description)
    }),
    remove: repo.filter(l => isGroups(l.name, config) && !listed.some(x => x.name === l.name) && !config.bot.some(x => x.name === l.name)).map(l => l.name)
  }
}

/**
 * What `ci.ts --check` holds the file to: every type and scope commitlint allows has its label and no other, each
 * group's labels carry its prefix, and each size threshold names a size label.
 * @param config the label set
 * @returns each problem, empty when there are none
 */
export async function labelProblems(config: LabelConfig): Promise<string[]> {
  const { types, scopes } = await commitlintEnums()
  const namesOf = (id: GroupId) => config.groups[id].labels.map(l => l.name)
  const prefixed = GROUP_IDS.flatMap(id =>
    id === 'risk'
      ? []
      : config.groups[id].labels
          .filter(l => !config.groups[id].prefixes.some(p => l.name.startsWith(p)))
          .map(l => `labels.yml: ${l.name} lacks its group's prefix`)
  )
  const thresholds = config.size.thresholds.filter(t => !namesOf('size').includes(t.label)).map(t => `labels.yml: the size threshold ${t.label} has no label`)
  // A bot's label must be no group's, or the labeller would add or remove it, and the sync could delete it.
  const owned = config.bot.filter(l => isGroups(l.name, config)).map(l => `labels.yml: the bot label ${l.name} is in a group`)
  const revived = GROUP_IDS.flatMap(id =>
    namesOf(id)
      .filter(n => config.retired.some(p => n.startsWith(p)))
      .map(n => `labels.yml: ${n} is in a retired group`)
  )

  return [
    ...sameLabels(
      'type',
      namesOf('type'),
      types.map(t => `type: ${t}`)
    ),
    ...sameLabels(
      'scope',
      namesOf('scope'),
      scopes.map(s => `scope: ${s}`)
    ),
    ...prefixed,
    ...thresholds,
    ...owned,
    ...revived
  ]
}

/** A self-test's files, each changing `lines` lines. */
const files = (paths: string[], lines = 1) => paths.map(path => ({ path, additions: lines, deletions: 0 }))

/** A self-test's pull request, by a person unless it says otherwise. */
const prOf = (title: Title, paths: string[], lines = 1, body = ''): PullRequest => ({ title, files: files(paths, lines), body, isBot: false })

/** The module's own checks, run by `bun tools/ci/ci.ts --self-test`. */
export async function selfTest(eq: (a: unknown, b: unknown, what: string) => void): Promise<void> {
  const config = labelConfigOf()

  eq(await labelProblems(config), [], 'labels: the file matches commitlint')
  eq(await titleOf('feat(cockpit)!: a new pane'), { type: 'feat', scope: 'cockpit', isBreaking: true }, 'title: type, scope and "!"')
  eq(await titleOf('docs: words'), { type: 'docs', scope: null, isBreaking: false }, 'title: no scope')

  const feat = labelsFor(prOf({ type: 'feat', scope: 'cockpit', isBreaking: false }, ['hooks/cockpit/pane.tsx'], 60), config)
  eq(feat, ['type: feat', 'scope: cockpit', 'size: M'], 'labels: a feat in cockpit, no risk')

  const docs = labelsFor(prOf({ type: 'docs', scope: 'docs', isBreaking: false }, ['docs/guide/configuration.md'], 3), config)
  eq(docs, ['type: docs', 'scope: docs', 'size: XS'], 'labels: docs only')

  const workflow = labelsFor(prOf({ type: 'ci', scope: 'ci', isBreaking: false }, ['.github/workflows/canary.yml'], 20), config)
  eq(workflow, ['type: ci', 'scope: ci', 'size: S', 'needs: maintainer'], 'labels: a workflow change, one risk label')

  const breaking = labelsFor(prOf({ type: 'fix', scope: null, isBreaking: true }, ['hooks/shared/held.ts'], 600), config)
  eq(breaking, ['type: fix', 'size: XL', 'breaking'], 'labels: "!" is breaking; 600 lines is XL; no scope, no scope label')

  const both = labelsFor(prOf({ type: 'feat', scope: 'ci,docs', isBreaking: true }, ['.github/workflows/ci.yml', 'docs/a.md'], 5), config)
  eq(both, ['type: feat', 'scope: ci', 'size: S', 'breaking', 'needs: maintainer'], 'labels: both risks, the one case of five; one scope from a list')
  eq(
    [feat, docs, workflow, breaking].every(l => l.length <= 4),
    true,
    'labels: at most four but for both risks'
  )

  // needs: maintainer, case by case: what it touches, or a one-way door in the body; a visual change alone never.
  const fix = { type: 'fix', scope: null, isBreaking: false }
  const needs = (pr: PullRequest) => labelsFor(pr, config).includes('needs: maintainer')
  for (const [path, why] of [
    ['release-please-config.json', 'release-please'],
    ['.release-please-manifest.json', "release-please's manifest"],
    ['.claude-plugin/plugin.json', 'the released manifest'],
    ['tools/dist/build.ts', 'the Dist build'],
    ['.github/workflows/release.yml', 'the Dist job'],
    ['.github/actions/setup/action.yml', 'an action'],
    ['.github/rulesets/main.json', 'a ruleset'],
    ['.github/CODEOWNERS', 'code owners'],
    ['.claude/settings.json', 'agent settings'],
    ['.claude/hooks/check.sh', 'an agent hook'],
    ['AGENTS.md', 'agent instructions'],
    ['hooks/shared/url.ts', 'the project path guard'],
    ['hooks/cockpit/guard.ts', "the file reads' guard and git's argument lists"],
    ['statusline/io.ts', "the status line's cache guards"],
    ['statusline/ansi.ts', "the terminal's escape stripping"],
    ['hooks/statusline/settings.ts', 'shell quoting in settings.json'],
    ['hooks/transcript/rows/secret.ts', 'the secret detector']
  ]) {
    eq(needs(prOf(fix, [path ?? ''])), true, `needs: maintainer: ${why}`)
  }
  eq(
    labelsFor(
      prOf({ type: 'feat', scope: 'cockpit', isBreaking: false }, ['hooks/cockpit/rows/turn.tsx', 'hooks/shared/look/glyphs.ts', 'docs/design/cockpit.md'], 40),
      config
    ),
    ['type: feat', 'scope: cockpit', 'size: M'],
    'needs: maintainer: a Cockpit visual change alone gets none'
  )
  eq(needs(prOf(fix, ['hooks/cockpit/work.ts'], 40)), false, 'needs: maintainer: FILES and its diffs, the guard aside, get none')
  eq(needs(prOf(fix, ['statusline/look/bar.ts'])), false, 'needs: maintainer: a status line visual change alone gets none')
  eq(needs(prOf(fix, ['docs/a.md'], 1, '## Merge Danger\n\n**Door:** one-way\n\nDeletes the cache.')), true, 'needs: maintainer: a one-way door')
  eq(needs(prOf(fix, ['docs/a.md'], 1, '## Merge Danger\n\n**Door:** two-way')), false, 'needs: maintainer: a two-way door is not')
  eq(needs(prOf(fix, ['docs/a.md'], 1, '**Door:** <one-way or two-way>')), false, "needs: maintainer: the template's placeholder is not a door")

  eq(
    labelsFor(prOf({ type: 'docs', scope: 'site', isBreaking: false }, ['site/index.html'], 3), config),
    ['type: docs', 'scope: site', 'size: XS'],
    'labels: the website has its scope'
  )
  eq(
    labelsFor({ ...prOf({ type: 'chore', scope: 'release', isBreaking: false }, ['.release-please-manifest.json']), isBot: true }, config),
    [],
    "labels: a bot's pull request (release-please, Dependabot) gets none, so its labeller labels come off"
  )

  eq(linesOf({ files: [...files(['tools/bun.lock'], 900), ...files(['tools/ci/ci.ts'], 4)] }, config.size.exclude), 4, 'size: a lockfile is not counted')
  eq(
    labelChange(
      ['type: fix', 'size: S', 'area: docs', 'door: two-way', 'needs-spec', 'autorelease: pending', 'dependencies'],
      ['type: feat', 'size: S'],
      config
    ),
    { add: ['type: feat'], remove: ['type: fix', 'area: docs', 'door: two-way'] },
    'change: managed and retired labels only; hand-set and bot labels stay'
  )
  eq(
    labelSync(
      [
        { name: 'type: feat', color: '000000', description: 'old' },
        { name: 'type: gone', color: '000000', description: '' },
        { name: 'area: plugin', color: '0e6027', description: '' },
        { name: 'door: one-way', color: 'd93f0b', description: '' },
        { name: 'needs-spec', color: '000000', description: '' },
        { name: 'bug', color: 'd73a4a', description: '' }
      ],
      config
    ).remove,
    ['type: gone', 'area: plugin', 'door: one-way'],
    "sync: deletes a managed group's label the file no longer lists, and every retired group's"
  )

  // release-please's labels: kept as the file says, created when missing, never deleted, never applied.
  const botSync = labelSync([{ name: 'autorelease: pending', color: '000000', description: 'old' }], config)
  eq(
    {
      create: botSync.create.filter(l => l.name.startsWith('autorelease')).map(l => l.name),
      update: botSync.update.map(l => l.name),
      remove: botSync.remove
    },
    { create: ['autorelease: tagged'], update: ['autorelease: pending'], remove: [] },
    "sync: a bot's labels are created and kept to the file, and never deleted"
  )
  eq(
    labelChange(['autorelease: pending', 'autorelease: tagged', 'type: chore'], [], config),
    { add: [], remove: ['type: chore'] },
    "change: the labeller never takes off a bot's label"
  )
  eq(
    labelsFor({ ...prOf({ type: 'chore', scope: 'release', isBreaking: false }, ['CHANGELOG.md']), isBot: false }, config).some(l =>
      l.startsWith('autorelease')
    ),
    false,
    "labels: the labeller never adds a bot's label"
  )
}
