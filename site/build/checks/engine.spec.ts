// Bun is pinned once, in the repository's mise.toml. package.json's engines.bun only repeats it for readers and
// registries (bun install does not check engines), so this holds the copy to the pin.
import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import pkg from '../../package.json'

const mise = Bun.TOML.parse(readFileSync(join(import.meta.dir, '..', '..', '..', 'mise.toml'), 'utf8'))

test("package.json's engines.bun is the Bun mise.toml pins", () => {
  expect(mise).toMatchObject({ tools: { bun: pkg.engines.bun } })
})
