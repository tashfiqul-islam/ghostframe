import { expect, test } from 'claude-code/testing'

import { programPlaces } from '../../hooks/shared/program'

// A program runs from an absolute folder on PATH, never the current folder: a relative entry, an empty one and, on
// Windows, a path rooted on no drive are no places to look.
test('the places a program runs from are PATH`s absolute folders, in order, and nothing relative', () => {
  expect(programPlaces('git', 'C:\\Git\\cmd;.;;bin;\\tools;D:/b/;\\\\host\\share\\bin', 'windows')).toEqual([
    'C:\\Git\\cmd\\git.exe',
    'D:/b\\git.exe',
    '\\\\host\\share\\bin\\git.exe'
  ])
  expect(programPlaces('bun', '/usr/bin:.::bin:/opt/bun/bin/', 'linux')).toEqual(['/usr/bin/bun', '/opt/bun/bin/bun'])
  expect(programPlaces('git', 'C:\\Git\\cmd', 'win32')).toEqual(['C:\\Git\\cmd\\git.exe'])
  expect(programPlaces('git', undefined, 'macos')).toEqual([])
})
