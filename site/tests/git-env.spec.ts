import { expect, test } from 'bun:test'

// tests/git-env.ts runs before every spec: no git hook variable may reach a spec's git, or the code it tests.
test('no GIT_* variable reaches a spec, whatever a git hook exported', () => {
  expect(Object.keys(process.env).filter(name => /^GIT_/i.test(name))).toEqual([])
})
