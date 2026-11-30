import { expect, test } from 'claude-code/testing'

import { asFolder, compared, diffArgs, isCaselessOn, isSame, placeFrom, slashed } from '../../hooks/cockpit/guard'

// The path guard's decisions (SECURITY.md, T2 and T3), without an engine. Through the real hooks, tests/cockpit/work.test.tsx
// and tests/cockpit/files.outside.test.tsx hold the same guard to what the pane reads.

/** A file's look as `$.fs.stat` gives it with links followed. */
const look = (realPath: string | null | undefined, size = 4) => ({ size, realPath })

test('a file that lands inside the session`s folder may be read, with its size', () => {
  expect(placeFrom(look('/repo/app/notes.txt', 12), '/repo/app', false)).toEqual({ isOutside: false, size: 12 })
})

test('a link out of the project, a sibling folder that shares its name`s start, and the folder itself are outside', () => {
  expect(placeFrom(look('/home/me/.ssh/id_ed25519'), '/repo/app', false).isOutside).toBe(true)
  expect(placeFrom(look('/repo/app-secrets/key.txt'), '/repo/app', false).isOutside).toBe(true)
  expect(placeFrom(look('/repo/app'), '/repo/app', false).isOutside).toBe(true)
})

test('a place that cannot be told is never read: a failed look, a look with no real path, a folder that cannot be placed', () => {
  expect(placeFrom(undefined, '/repo', false)).toEqual({ isOutside: true, size: undefined })
  expect(placeFrom(look(undefined), '/repo', false)).toEqual({ isOutside: true, size: undefined })
  expect(placeFrom(look(null), '/repo', false)).toEqual({ isOutside: true, size: undefined })
  expect(placeFrom(look('/repo/a.txt'), undefined, false)).toEqual({ isOutside: true, size: undefined })
  expect(placeFrom(look('/repo/a.txt'), null, false)).toEqual({ isOutside: true, size: undefined })
})

test('a file not there yet lands nowhere: nothing to read, and nothing refused', () => {
  expect(placeFrom(null, '/repo', false)).toEqual({ isOutside: false, size: undefined })
})

test('case: where the disk ignores it, another spelling of the folder is inside; where it does not, outside', () => {
  expect(placeFrom(look('/repo/App/secret.txt'), '/repo/app', true).isOutside).toBe(false)
  expect(placeFrom(look('/repo/App/secret.txt'), '/repo/app', false).isOutside).toBe(true)
})

test('only Windows and macOS ignore case; Linux, WSL and a platform not known compare exactly', () => {
  expect(['windows', 'macos', 'linux', 'wsl', 'unknown', undefined].map(isCaselessOn)).toEqual([true, true, false, false, false, false])
})

test('Windows spellings: long forms, backslashes and a trailing slash compare as the plain path', () => {
  expect(slashed('\\\\?\\D:\\repo\\app\\')).toBe('D:/repo/app')
  expect(slashed('\\\\?\\UNC\\host\\share\\x')).toBe('//host/share/x')
  expect(placeFrom(look('\\\\?\\D:\\repo\\app\\a.txt'), 'D:\\repo\\app', true).isOutside).toBe(false)
  expect(compared('D:\\Repo\\A.txt', true)).toBe('d:/repo/a.txt')
  expect(isSame('\\\\?\\D:\\repo', 'D:/repo/', false)).toBe(true)
  expect(isSame(null, '/repo', false)).toBe(false)
})

test('a root keeps its slash as a command`s folder', () => {
  expect([asFolder('C:'), asFolder(''), asFolder('/repo')]).toEqual(['C:/', '/', '/repo'])
})

test('git: a path always follows `--`, so a file named as an option is never one', () => {
  expect(diffArgs('-x')).toEqual(['diff', '--no-ext-diff', '--no-textconv', 'HEAD', '--', '-x'])
  expect(diffArgs('--output=/tmp/x')).toEqual(['diff', '--no-ext-diff', '--no-textconv', 'HEAD', '--', '--output=/tmp/x'])
})
