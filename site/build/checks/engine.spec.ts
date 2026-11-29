// Bun is pinned once, in the repository's mise.toml. package.json's engines.bun only repeats it for readers and
// registries (bun install does not check engines), so this holds the copy to the pin.
import { expect, test } from 'bun:test'
import { readBunPin, siteRepo } from '#build/site-data/site-data'
import pkg from '../../package.json'

test("package.json's engines.bun is the Bun mise.toml pins", () => {
  expect(pkg.engines.bun).toBe(readBunPin(siteRepo()))
})
