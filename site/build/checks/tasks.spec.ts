// mise skips a task whose sources did not change (site/mise.toml), so a build that misses one of its inputs would be
// skipped while the page it writes goes stale. The build reads SITE_INPUTS from the repository: each one is a source.
import { expect, test } from 'bun:test'
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'astro/zod'
import { GLYPH_INPUTS, SITE_INPUTS } from '#build/site-data/site-data'
import { JOBS } from '../../../tools/ci/map'
import { FONTTOOLS_VERSION } from '../fonts/inputs'

const task = z.object({ sources: z.array(z.string()) })
const config = z.object({ tasks: z.object({ build: task, fonts: task.extend({ tools: z.record(z.string(), z.unknown()) }) }) })
const { tasks } = config.parse(Bun.TOML.parse(readFileSync(join(import.meta.dir, '..', '..', 'mise.toml'), 'utf8')))
const { sources } = tasks.build
// A folder input stands for every file in it.
const source = (input: string): string => (statSync(join(import.meta.dir, '..', '..', '..', input)).isDirectory() ? `../${input}/**/*` : `../${input}`)

test.each([...SITE_INPUTS])("the build task's sources include the site input %s", input => {
  expect(sources).toContain(source(input))
})

// The subset script's own inputs (pins, flags, fontTools's version) live in build/fonts/inputs.ts: editing it reruns the task,
// and the version it hashes is the one the task installs.
test("the fonts task's sources include build/fonts/inputs.ts", () => {
  expect(tasks.fonts.sources).toContain('build/fonts/inputs.ts')
})

test('the fonts task installs the fontTools version inputs.ts hashes', () => {
  expect(tasks.fonts.tools['pipx:fonttools']).toMatchObject({ version: FONTTOOLS_VERSION })
})

// The fonts task reads the handoff's strings through GLYPH_INPUTS: a change to one must rebuild the subsets.
test.each([...GLYPH_INPUTS])("the fonts task's sources include the glyph input %s", input => {
  expect(tasks.fonts.sources).toContain(`../${input}`)
})

// CI splits `check` over the website's jobs (tools/ci/map.ts), each step calling the site's tasks: together they run
// what `check` runs, through the tasks it calls, and nothing else but what those depend on (the build, run once).
const entry = z.union([z.string(), z.object({ task: z.string() }), z.object({ tasks: z.array(z.string()) })])
const all = z.record(z.string(), z.object({ run: z.union([z.string(), z.array(entry)]).optional(), depends: z.array(z.string()).optional() }))
const every = z.object({ tasks: all }).parse(Bun.TOML.parse(readFileSync(join(import.meta.dir, '..', '..', 'mise.toml'), 'utf8'))).tasks
/** The tasks a task runs: itself, or, when its run is a list of tasks, theirs. */
const ran = (name: string): string[] => {
  const run = every[name]?.run
  if (!Array.isArray(run) || run.some(e => typeof e === 'string')) return [name]
  return run.flatMap(e => (typeof e === 'string' ? [] : 'task' in e ? ran(e.task) : e.tasks.flatMap(ran)))
}
/** Every task a task reaches: itself and, when its run is a list of tasks, theirs, in depth. */
const reached = (name: string): string[] => {
  const run = every[name]?.run
  if (!Array.isArray(run)) return [name]
  return [name, ...run.flatMap(e => (typeof e === 'string' ? [] : 'task' in e ? reached(e.task) : e.tasks.flatMap(reached)))]
}
const local = ran('check')
// A step's task name, without the arguments it passes on (the browser test jobs' --shard).
const ci = JOBS.filter(j => j.runs === 'site')
  .flatMap(j => j.steps ?? [])
  .flatMap(s => /^mise -C site run (.+)$/.exec(s.run)?.[1]?.split(' ::: ') ?? [])
  .map(call => call.split(' ')[0] ?? call)

test("CI's website steps run every task `check` runs", () => {
  expect(ci).toEqual(expect.arrayContaining(local))
})

test("CI's website build runs the deploy's dry run, as `check` does", () => {
  expect(local).toContain('deploy-check')
  expect(ci).toContain('deploy-check')
})

test("CI's website steps run no task `check` does not, but what those depend on", () => {
  const depends = new Set(reached('check').flatMap(t => every[t]?.depends ?? []))
  expect(ci.filter(t => !local.includes(t) && !depends.has(t))).toEqual([])
})
