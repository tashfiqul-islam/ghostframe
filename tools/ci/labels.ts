// The PR labeller (docs/development/ci.md, "Labels"): the labels a pull request should carry, worked out from its title,
// its body and its files, and the change from the labels it has. The label set is `.github/labels.yml`; the title is
// read by commitlint's own parser and config (tools/commitlint.config.ts), the files by CI's map (map.ts) in the
// comment's words (comment.ts), so none of them is written twice. The labeller adds and removes only the labels the
// file lists: any other label, set by hand or by a bot, is never touched.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import load from '@commitlint/load'
import { parse } from '@commitlint/parse'

import { areaWords } from './comment'
import { AREAS, planOf } from './map'

/** One label, as the file and GitHub's API spell it. */
export type Label = { name: string; color: string; description: string }

/** A group of labels: the prefixes that mark a label as the group's, and its labels. */
export type Group = { prefixes: string[]; labels: Label[] }

export const GROUP_IDS = ['type', 'scope', 'area', 'size', 'risk'] as const
export type GroupId = (typeof GROUP_IDS)[number]

/** `.github/labels.yml`, read and checked. */
export type LabelConfig = {
  groups: Record<GroupId, Group>
  size: { thresholds: { label: string; below?: number }[]; exclude: string[] }
  maintainer: { areas: string[]; paths: string[] }
}

/** A title as commitlint reads it: its type and scope (null when it has none), and whether a "!" marks it breaking. */
export type Title = { type: string | null; scope: string | null; isBreaking: boolean }

/** What the labeller reads of a pull request. */
export type PullRequest = { title: Title; body: string; files: { path: string; additions: number; deletions: number }[] }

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
  const groupOf = (id: GroupId): Group => {
    const g = groupsRaw[id]

    if (!isRecord(g) || !Array.isArray(g['labels'])) throw new Error(`labels.yml: group ${id} has no labels`)
    const labels = g['labels'].map((l: unknown): Label => {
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

    return { prefixes: stringsOf(g['prefixes'], `${id}.prefixes`), labels }
  }
  const groups: Record<GroupId, Group> = { type: groupOf('type'), scope: groupOf('scope'), area: groupOf('area'), size: groupOf('size'), risk: groupOf('risk') }
  const size = raw['size']
  const maintainer = raw['maintainer']

  if (!isRecord(size) || !Array.isArray(size['thresholds']) || !isRecord(maintainer)) throw new Error('labels.yml: size or maintainer is missing')
  const thresholds = size['thresholds'].map((t: unknown) => {
    const label = isRecord(t) ? t['label'] : undefined
    const below = isRecord(t) ? t['below'] : undefined

    if (typeof label !== 'string' || (below !== undefined && typeof below !== 'number'))
      throw new Error('labels.yml: a size threshold needs a label and a number')

    return below === undefined ? { label } : { label, below }
  })

  return {
    groups,
    size: { thresholds, exclude: stringsOf(size['exclude'], 'size.exclude') },
    maintainer: { areas: stringsOf(maintainer['areas'], 'maintainer.areas'), paths: stringsOf(maintainer['paths'], 'maintainer.paths') }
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
 * The door a body's Merge Danger section names: `**Door:** one-way` or `two-way`, in that section only.
 * @param body the pull request's body
 * @returns the door, or undefined when the section or its door is missing
 */
export function doorOf(body: string): 'one-way' | 'two-way' | undefined {
  const section = /^##\s*Merge Danger\s*$([\s\S]*?)(?=^##\s|$(?![\s\S]))/m.exec(body)?.[1] ?? ''
  const door = /\*\*Door:\*\*\s*(one-way|two-way)\b/i.exec(section)?.[1]?.toLowerCase()

  return door === 'one-way' || door === 'two-way' ? door : undefined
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
 * The labels a pull request should carry, from its title, body and files.
 * @param pr the pull request
 * @param config the label set
 * @returns the labels, by name
 */
export function labelsFor(pr: PullRequest, config: LabelConfig): string[] {
  const known = new Set(GROUP_IDS.flatMap(id => config.groups[id].labels.map(l => l.name)))
  const plan = planOf(pr.files.map(f => f.path))
  const lines = linesOf(pr, config.size.exclude)
  const size = config.size.thresholds.find(t => t.below === undefined || lines < t.below)?.label
  const paths = config.maintainer.paths.map(p => new Bun.Glob(p))
  const isMaintainers = plan.areas.some(a => config.maintainer.areas.includes(a)) || pr.files.some(f => paths.some(g => g.match(f.path)))
  const door = doorOf(pr.body)
  const wanted = [
    ...(pr.title.type === null ? [] : [`type: ${pr.title.type}`]),
    ...(pr.title.scope === null ? [] : pr.title.scope.split(/[,/]/).map(s => `scope: ${s.trim()}`)),
    ...areaWords(plan.areas.filter(a => a !== 'all' || plan.files.some(f => f.rule !== 'unclassified'))).map(w => `area: ${w}`),
    ...(size === undefined ? [] : [size]),
    ...(pr.title.isBreaking ? ['breaking'] : []),
    ...(door === undefined ? [] : [`door: ${door}`]),
    ...(isMaintainers ? ['needs: maintainer'] : [])
  ]

  // A label the file does not list (a scope commitlint refuses, an area with no label) is left off, not made up.
  return [...new Set(wanted)].filter(l => known.has(l))
}

/**
 * The change from the labels a pull request has to the ones it should: only labels the file lists are added or
 * removed, so a label set by hand or by a bot stays.
 * @param has the labels it has
 * @param wanted the labels it should carry (`labelsFor`)
 * @param config the label set
 * @returns the labels to add and to remove
 */
export function labelChange(has: readonly string[], wanted: readonly string[], config: LabelConfig): { add: string[]; remove: string[] } {
  const managed = new Set(GROUP_IDS.flatMap(id => config.groups[id].labels.map(l => l.name)))

  return { add: wanted.filter(l => !has.includes(l)), remove: has.filter(l => managed.has(l) && !wanted.includes(l)) }
}

/** Whether a label belongs to a managed group: one the file lists, or one with a group's prefix. */
const isGroups = (name: string, config: LabelConfig): boolean =>
  GROUP_IDS.some(id => config.groups[id].labels.some(l => l.name === name) || config.groups[id].prefixes.some(p => name.startsWith(p)))

/**
 * The repo's labels made to match the file: each listed label created or updated, and each label of a managed group the
 * file no longer lists deleted. A label in no group is never touched.
 * @param repo the labels the repository has
 * @param config the label set
 * @returns what to create, update and delete
 */
export function labelSync(repo: readonly Label[], config: LabelConfig): { create: Label[]; update: Label[]; remove: string[] } {
  const listed = GROUP_IDS.flatMap(id => config.groups[id].labels)
  const byName = new Map(repo.map(l => [l.name, l]))

  return {
    create: listed.filter(l => !byName.has(l.name)),
    update: listed.filter(l => {
      const had = byName.get(l.name)

      return had !== undefined && (had.color.toLowerCase() !== l.color || had.description !== l.description)
    }),
    remove: repo.filter(l => isGroups(l.name, config) && !listed.some(x => x.name === l.name)).map(l => l.name)
  }
}

/**
 * What `ci.ts --check` holds the file to: every type and scope commitlint allows has its label and no other, every area
 * the map sorts files into has its label, and each group's labels carry its prefix.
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
    ...sameLabels(
      'area',
      namesOf('area'),
      areaWords(AREAS).map(w => `area: ${w}`)
    ),
    ...prefixed,
    ...thresholds
  ]
}

/** A self-test's files, each changing `lines` lines. */
const files = (paths: string[], lines = 1) => paths.map(path => ({ path, additions: lines, deletions: 0 }))
/** A self-test's body with a Merge Danger section naming its door. */
const body = (door: string) => `## Summary\n\nx\n\n## Merge Danger\n\n**Door:** ${door}\n\n**Blast Radius:** y\n`

/** The module's own checks, run by `bun tools/ci/ci.ts --self-test`. */
export async function selfTest(eq: (a: unknown, b: unknown, what: string) => void): Promise<void> {
  const config = labelConfigOf()

  eq(await labelProblems(config), [], 'labels: the file matches commitlint and the map')
  eq(await titleOf('feat(cockpit)!: a new pane'), { type: 'feat', scope: 'cockpit', isBreaking: true }, 'title: type, scope and "!"')
  eq(await titleOf('docs: words'), { type: 'docs', scope: null, isBreaking: false }, 'title: no scope')

  const feat = labelsFor(
    { title: { type: 'feat', scope: 'cockpit', isBreaking: false }, body: body('two-way'), files: files(['hooks/cockpit/pane.tsx'], 60) },
    config
  )
  eq(feat, ['type: feat', 'scope: cockpit', 'area: performance', 'area: plugin', 'size: M', 'door: two-way'], 'labels: a feat in cockpit')

  const docs = labelsFor({ title: { type: 'docs', scope: 'docs', isBreaking: false }, body: '', files: files(['docs/guide/configuration.md'], 3) }, config)
  eq(docs, ['type: docs', 'scope: docs', 'area: docs', 'size: XS'], 'labels: docs only, no door without a Merge Danger section')

  const workflow = labelsFor(
    { title: { type: 'ci', scope: 'ci', isBreaking: false }, body: body('one-way'), files: files(['.github/workflows/canary.yml'], 20) },
    config
  )
  eq(
    workflow.includes('area: workflows') && workflow.includes('needs: maintainer') && workflow.includes('door: one-way') && workflow.includes('size: S'),
    true,
    'labels: a workflow change needs a maintainer'
  )

  const breaking = labelsFor({ title: { type: 'fix', scope: null, isBreaking: true }, body: '', files: files(['hooks/shared/held.ts'], 600) }, config)
  eq([breaking.includes('breaking'), breaking.includes('size: XL')], [true, true], 'labels: "!" is breaking; 600 lines is XL')

  eq(linesOf({ files: [...files(['tools/bun.lock'], 900), ...files(['tools/ci/ci.ts'], 4)] }, config.size.exclude), 4, 'size: a lockfile is not counted')
  eq(doorOf('**Door:** one-way\n\n## Merge Danger\n\n**Door:** two-way'), 'two-way', 'door: read only in its section')
  eq(doorOf('## Summary\n\n**Door:** one-way'), undefined, 'door: none outside Merge Danger')
  eq(
    labelChange(['type: fix', 'size: S', 'needs-spec', 'autorelease: pending', 'dependencies'], ['type: feat', 'size: S'], config),
    { add: ['type: feat'], remove: ['type: fix'] },
    'change: managed labels only; hand-set and bot labels stay'
  )
  eq(
    labelSync(
      [
        { name: 'type: feat', color: '000000', description: 'old' },
        { name: 'type: gone', color: '000000', description: '' },
        { name: 'needs-spec', color: '000000', description: '' },
        { name: 'bug', color: 'd73a4a', description: '' }
      ],
      config
    ).remove,
    ['type: gone'],
    "sync: deletes only a managed group's label the file no longer lists"
  )
}
