// Where a program may run from: its absolute path, never a bare name. A bare name is looked for in the current folder
// first on Windows, by Node 22.3 and 26, Bun 1.4 and so the engine alike (unless NoDefaultCurrentDirectoryInExePath is
// set), and a relative PATH entry (`.`, or an empty one) is the current folder anywhere. ghostframe runs programs in
// the opened repository, or in a folder a model's command names, whose `git.exe` would then run as the user.
// Pure: the status line checks each place with node:fs (statusline/io.ts), the hooks with the engine (shared/run.ts).

/** Whether a platform is Windows, as `process.platform` (`win32`) or the engine (`windows`) names it. */
export const isWindowsOs = (platform: string | undefined): boolean => platform === 'win32' || platform === 'windows'

/**
 * The places a program may be run from, in PATH's order: its file (`name.exe` on Windows) in each absolute folder on
 * PATH. A relative entry is skipped, and so is a Windows path rooted on no drive (`\bin`, the current drive's).
 * @param name the program (`git`)
 * @param path the PATH variable's value
 * @param platform the system, as `process.platform` or the engine names it
 * @returns the absolute paths to look for, first to last
 */
export function programPlaces(name: string, path: string | undefined, platform: string | undefined): string[] {
  const isWindows = isWindowsOs(platform)
  const file = isWindows ? `${name}.exe` : name
  const isAbsolute = (dir: string): boolean => (isWindows ? /^(?:[A-Za-z]:[\\/]|[\\/]{2}[^\\/])/.test(dir) : dir.startsWith('/'))

  return (path ?? '')
    .split(isWindows ? ';' : ':')
    .filter(isAbsolute)
    .map(dir => `${dir.replace(/[\\/]+$/, '')}${isWindows ? '\\' : '/'}${file}`)
}
