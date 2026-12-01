// `bun test`'s preload (bunfig.toml): the run gets a temp folder of its own, and fails if the specs leave a `gf-*` or
// `ghostframe-bench-*` folder in it (tools/ci/leaks.ts).
import { afterAll } from 'bun:test'

import { leakMessage, privateTemp } from './ci/leaks'

const { finish } = privateTemp(process.env)

// A preload's afterAll runs once, after the last spec file; a throw there fails the run.
afterAll(() => {
  const left = finish()

  if (left.length > 0) throw new Error(leakMessage(left))
})
