// mise skips a task whose sources did not change (site/mise.toml), so a build that misses one of its inputs would be
// skipped while the page it writes goes stale. The build reads SITE_INPUTS from the repository: each one is a source.
import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'astro/zod'
import { GLYPH_INPUTS, SITE_INPUTS } from '#build/site-data/site-data'

const task = z.object({ sources: z.array(z.string()) })
const config = z.object({ tasks: z.object({ build: task, fonts: task }) })
const { tasks } = config.parse(Bun.TOML.parse(readFileSync(join(import.meta.dir, '..', '..', 'mise.toml'), 'utf8')))
const { sources } = tasks.build
// A folder input stands for every file in it.
const source = (input: string): string => (input === 'docs/design/brand' ? `../${input}/**/*` : `../${input}`)

test.each([...SITE_INPUTS])("the build task's sources include the site input %s", input => {
  expect(sources).toContain(source(input))
})

// The fonts task reads the handoff's strings through GLYPH_INPUTS: a change to one must rebuild the subsets.
test.each([...GLYPH_INPUTS])("the fonts task's sources include the glyph input %s", input => {
  expect(tasks.fonts.sources).toContain(`../${input}`)
})
