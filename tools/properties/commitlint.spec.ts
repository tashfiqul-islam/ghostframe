// The Title format check (tools/commitlint.config.ts, run by .github/workflows/pr.yml): a pull request that Dependabot
// opened may run past the header limit, since its title wording and directory are not ours to shorten. Its type and
// scope still count: they drive the changelog and the labels. A person's title keeps every rule.
import load from '@commitlint/load'
import lint from '@commitlint/lint'
import { describe, expect, test } from 'bun:test'
import { join } from 'node:path'

import { configFor } from '../commitlint.config'

const BOT = 'dependabot[bot]'
const LONG = `build(deps): bump playwright-core from 1.65.0 to 1.65.1 in /docs/assets in the shots group across 1 directory`

const problems = async (title: string, author: string): Promise<string[]> => {
  const loaded = await load(configFor(author), { cwd: join(import.meta.dir, '..') })
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- commitlint's loader types the preset's parser options as unknown; they are its parser's own
  const parserOpts = loaded.parserPreset?.parserOpts as NonNullable<NonNullable<Parameters<typeof lint>[2]>['parserOpts']>
  const report = await lint(title, loaded.rules, { parserOpts })

  return report.errors.map(e => e.name)
}

describe('Title format', () => {
  test('a title over 100 characters passes for Dependabot', async () => {
    expect(LONG.length).toBeGreaterThan(100)
    expect(await problems(LONG, BOT)).toEqual([])
  })

  test('the same title fails for a person, on length alone', async () => {
    expect(await problems(LONG, 'tashfiqul-islam')).toEqual(['header-max-length'])
  })

  test('Dependabot keeps the type and scope rules', async () => {
    expect(await problems(LONG.replace('build(deps)', 'build(deps-dev)'), BOT)).toEqual(['scope-enum'])
    expect(await problems(LONG.replace('build(deps)', 'bump(deps)'), BOT)).toEqual(['type-enum'])
  })
})
