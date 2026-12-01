// The timing tests (INP, the glyph field's long-frame test, the copy button's and nav frame's load-transition tests,
// and the usage range's 240 ms crossing) run in a project of their own, one at a time, after every other browser test: they measure the page's main
// thread and frames, or race ten loads, which sibling workers' CPU would otherwise skew (task 7, fix round 2; task 2c). Read from Playwright's own listing, so the config and the tags are checked together.
import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'astro/zod'
import config from '../playwright.config'

const site = join(import.meta.dir, '..')
const playwright = join(site, 'node_modules', '.bin', process.platform === 'win32' ? 'playwright.exe' : 'playwright')

/** The tests Playwright lists for a project, as `file › title path` without the project and line. */
function listed(project: string): string[] {
  const run = Bun.spawnSync([playwright, 'test', '--list', '--no-deps', `--project=${project}`], { cwd: site })
  if (run.exitCode !== 0) throw new Error(`playwright --list failed: ${run.stderr.toString()}`)
  return run.stdout
    .toString()
    .split('\n')
    .filter(line => line.includes(' › '))
    .map(line => line.replace(/^\s*\[[^\]]+\]\s*›\s*/, '').replace(/:\d+:\d+/, ''))
}

test('the timing project runs one test at a time, after the desktop project, with the same browser settings', () => {
  const projects = config.projects ?? []
  const desktop = projects.find(p => p.name === 'desktop')
  const timing = projects.find(p => p.name === 'timing')
  expect(timing?.workers).toBe(1)
  expect(timing?.fullyParallel).toBe(false)
  expect(timing?.dependencies).toEqual(['desktop'])
  expect(timing?.use).toEqual(desktop?.use)
})

test("the timing project holds every INP test, the long-frame test of the glyph field, the load-transition tests and the usage range's crossing; desktop holds none", () => {
  const timing = listed('timing')
  const desktop = listed('desktop')
  const inp = (line: string) => line.startsWith('tests\\inp.e2e.ts') || line.startsWith('tests/inp.e2e.ts')
  // The load-transition tests open ten contexts at once, each with its stylesheet 400 ms late: under a loaded run
  // they timed out (task 2c), so they run alone too.
  const timed = (line: string) =>
    line.includes('paints the field without a main-thread task over 50 ms') ||
    line.includes('starts no transition at load, its stylesheet late') ||
    line.includes('the state changes at eyeThresholds.busy and .hot')
  expect(timing.filter(inp).length).toBeGreaterThanOrEqual(4)
  expect(timing.filter(line => !inp(line)).toSorted()).toEqual([
    expect.stringMatching(/copy-button\.e2e\.ts.*stylesheet late, under no-preference$/),
    expect.stringMatching(/copy-button\.e2e\.ts.*stylesheet late, under reduce$/),
    expect.stringMatching(/glyph-field\.e2e\.ts.*main-thread task over 50 ms/),
    expect.stringMatching(/nav\.e2e\.ts.*stylesheet late$/),
    // It reads the 240 ms colour crossing while it runs, which a loaded run's CPU let end first (fix wave item 14).
    expect.stringMatching(/usage-slider\.e2e\.ts.*the state changes at eyeThresholds\.busy and \.hot/)
  ])
  expect(desktop.filter(line => inp(line) || timed(line))).toEqual([])
  // The glyph field's other tests stay on desktop.
  expect(desktop.filter(line => line.includes('glyph-field.e2e.ts')).length).toBeGreaterThan(5)
  // Two Playwright listings, each a cold Node start that loads every browser test: under the pre-push gate's parallel
  // load they took over bun's 5 s default.
}, 30_000)

// CI runs the desktop project in shards, one job each (tools/ci/map.ts), and the timing project alone: the mise tasks
// are those commands. Together they must run every test once. Playwright shards a project's tests but runs a
// dependency project whole in every shard, which is why the timing task passes --no-deps and the shards name their project.
test('the desktop shards and the timing task together run every browser test once', () => {
  const { tasks } = z
    .object({ tasks: z.record(z.string(), z.object({ run: z.unknown() })) })
    .parse(Bun.TOML.parse(readFileSync(join(site, 'mise.toml'), 'utf8')))
  const shards = Object.keys(tasks)
    .filter(name => /^e2e-desktop-\d+$/.test(name))
    .toSorted()
  expect(shards.length).toBeGreaterThan(1)
  expect(shards.map(name => tasks[name]?.run)).toEqual(shards.map((_, i) => `playwright test --project=desktop --shard=${i + 1}/${shards.length}`))
  expect(tasks['e2e-timing']?.run).toBe('playwright test --project=timing --no-deps')
  const listing = (...args: string[]): string[] => {
    const run = Bun.spawnSync([playwright, 'test', '--list', ...args], { cwd: site })
    if (run.exitCode !== 0) throw new Error(`playwright --list failed: ${run.stderr.toString()}`)
    return run.stdout
      .toString()
      .split('\n')
      .filter(line => line.includes(' › '))
  }
  const run = [...shards.flatMap((_, i) => listing('--project=desktop', `--shard=${i + 1}/${shards.length}`)), ...listing('--project=timing', '--no-deps')]
  expect(run.toSorted()).toEqual([...listing('--project=desktop'), ...listing('--project=timing', '--no-deps')].toSorted())
}, 60_000)
