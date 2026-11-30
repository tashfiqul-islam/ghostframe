// The status line's I/O: git's answer, the rate-limit cache across sessions, the icons setting, colour depth.
import { describe, expect, test } from 'bun:test'
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'

import { ansi, depthOf, xterm256 } from './ansi.ts'
import { factsOf, limitsOf } from './facts.ts'
import {
  cacheDir,
  dirtyOf,
  gitIn,
  gitOf,
  headOf,
  iconsOn,
  isOwnFile,
  isRemoteGitDir,
  readLimits,
  REFRESH_TRIES,
  refreshGit,
  spawnRefresh,
  writeAtomic,
  writeLimits
} from './io.ts'
import { len, render } from './render.ts'
import { NORMAL, PRESSURE } from './samples.ts'
import { specEnv } from './testenv.ts'
import type { Seg } from './render.ts'
import { timed } from '../tests/support/prepush.ts'

const timing = timed(test)

const NOW = Date.UTC(2026, 10, 26, 12, 0, 0)
const dir = mkdtempSync(join(tmpdir(), 'gf-statusline-spec-'))
const text = (row: readonly Seg[] | undefined): string => (row ?? []).map(s => s.t).join('')

describe('git', () => {
  const git = (cwd: string, ...args: string[]): void => {
    const r = Bun.spawnSync(['git', '-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], {
      stderr: 'pipe',
      env: specEnv()
    })

    if (r.exitCode !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr.toString()}`)
  }
  const repo = (): string => {
    const at = mkdtempSync(join(tmpdir(), 'gf-git-'))

    git(at, 'init', '-q', '-b', 'main')
    writeFileSync(join(at, 'a.txt'), 'one\n')
    git(at, 'add', 'a.txt')
    git(at, 'commit', '-q', '-m', 'one')

    return at
  }
  const fresh = (): string => mkdtempSync(join(tmpdir(), 'gf-git-cache-'))
  /** What the status line shows for a folder once git has answered: the branch, and whether anything is uncommitted. */
  const stateOf = (at: string): { branch: string | null; dirty: boolean | null } => ({ branch: headOf(at), dirty: dirtyOf(at) })

  test('outside a repository: null, no git run asked for, and nothing thrown', () => {
    const outside = mkdtempSync(join(tmpdir(), 'gf-not-a-repo-'))
    const asked: string[] = []

    expect(gitOf(outside, NOW, dir, d => asked.push(d))).toBeNull()
    expect(gitOf(outside, NOW + 1000, dir, d => asked.push(d))).toBeNull()
    expect(asked).toEqual([])
  })

  test('the render never waits on git: the branch at once, the dirty mark from the last answer, and one refresh asked for', () => {
    const r = repo()
    const cache = fresh()
    const asked: string[] = []
    const refresh = (d: string, c: string): void => {
      asked.push(d)
      refreshGit(d, NOW, c)
    }

    writeFileSync(join(r, 'c.txt'), 'c\n')
    // The first draw in a folder: no answer yet, so no mark; a refresh is asked for once, however often it draws.
    expect(gitOf(r, NOW, cache, () => asked.push(r))).toEqual({ branch: 'main', dirty: false })
    expect(gitOf(r, NOW + 100, cache, () => asked.push(r))).toEqual({ branch: 'main', dirty: false })
    expect(asked).toEqual([r])
    // The refresh's answer is drawn from then on, for 5 s.
    refresh(r, cache)
    expect(gitOf(r, NOW + 200, cache, () => asked.push('again'))).toEqual({ branch: 'main', dirty: true })
    expect(asked).toEqual([r, r])
    // Older than that, it is still drawn while one more refresh is asked for.
    expect(gitOf(r, NOW + 6000, cache, () => asked.push('stale'))).toEqual({ branch: 'main', dirty: true })
    expect(asked).toEqual([r, r, 'stale'])
  })

  test('the refresh as the status line starts it: a process of its own, which writes the answer for the next draw', async () => {
    const r = repo()
    const cache = fresh()

    writeFileSync(join(r, 'c.txt'), 'c\n')
    expect(gitOf(r, Date.now(), cache, spawnRefresh(join(import.meta.dir, 'main.ts')))?.dirty).toBe(false)
    for (let i = 0; i < 100 && gitOf(r, Date.now(), cache, () => undefined)?.dirty !== true; i++) await Bun.sleep(50)
    expect(gitOf(r, Date.now(), cache, () => undefined)).toEqual({ branch: 'main', dirty: true })
  })

  // Windows refuses to rename over a file another process has open (EPERM): a render reading the cache file, or a
  // poll, while the refresh writes its answer. The answer was lost, and no refresh was asked for again for 10 s.
  /** Another process that opens a file, says so at once (an unbuffered write), keeps it open `ms`, and closes it. */
  const holder = async (path: string, ms: number): Promise<Bun.Subprocess> => {
    const reader = Bun.spawn(
      [
        process.execPath,
        '-e',
        'const fs = require("node:fs"); const fd = fs.openSync(process.argv[1], "r"); fs.writeSync(1, "open\\n"); Bun.sleepSync(Number(process.argv[2])); fs.closeSync(fd)',
        path,
        String(ms)
      ],
      { stdout: 'pipe', env: specEnv() }
    )
    const said = await (reader.stdout as ReadableStream<Uint8Array>).getReader().read()

    if (!new TextDecoder().decode(said.value).includes('open')) throw new Error('the holder did not open the file')

    return reader
  }
  /** Runs `body` with GF_DEBUG on and the user's cache folder pointed at `cache`, then puts the environment back. */
  const withDebug = <T>(cache: string, body: () => T): T => {
    const keep = { ...process.env }

    Object.assign(process.env, { GF_DEBUG: '1', LOCALAPPDATA: cache, XDG_CACHE_HOME: cache, ...(process.platform === 'darwin' ? { HOME: cache } : {}) })
    try {
      return body()
    } finally {
      for (const k of ['GF_DEBUG', 'LOCALAPPDATA', 'XDG_CACHE_HOME', 'HOME']) {
        if (keep[k] === undefined) delete process.env[k]
        else process.env[k] = keep[k]
      }
    }
  }
  const debugLog = (cache: string): string => {
    const log = readdirSync(cache, { recursive: true, encoding: 'utf8' }).find(f => f.endsWith('debug.log'))

    return log === undefined ? '' : readFileSync(join(cache, log), 'utf8')
  }

  test('the refresh’s write goes through while another process holds the file open for a moment', async () => {
    const path = join(fresh(), 'git-0000000a.json')

    writeAtomic(path, '{"asked":1}')
    const reader = await holder(path, 60)

    writeAtomic(path, '{"at":2}', REFRESH_TRIES)
    await reader.exited
    expect(readFileSync(path, 'utf8')).toBe('{"at":2}')
    expect(readdirSync(join(path, '..')).filter(f => f.endsWith('.tmp'))).toEqual([])
  })

  timing('a render never waits on a held cache file: it skips its mark and leaves the answer to the refresh', async () => {
    const r = repo()
    const cache = fresh()

    refreshGit(r, NOW - 60_000, cache)
    const file = readdirSync(cache).find(f => /^git-[0-9a-f]{8}\.json$/.test(f))

    if (file === undefined) throw new Error('no cache file')
    const reader = await holder(join(cache, file), 400)
    const asked: string[] = []
    const t0 = performance.now()
    const got = withDebug(cache, () => gitOf(r, NOW, cache, d => void asked.push(d)))
    const ms = performance.now() - t0

    withDebug(cache, () => writeLimits({ five_hour: { used_percentage: 1, resets_at: NOW + 60_000 }, seven_day: null }, join(cache, file)))
    const total = performance.now() - t0

    await reader.exited
    expect(got).toEqual({ branch: 'main', dirty: false })
    // The refresh is asked for either way; a retrying write would have waited up to 200 ms, here 400 ms held.
    expect(asked).toEqual([r])
    expect(ms).toBeLessThan(100)
    expect(total).toBeLessThan(150)
    if (process.platform === 'win32') expect(debugLog(cache)).toContain('its mark not written (the cache file is held)')
    expect(debugLog(cache)).not.toContain('try 2 of')
    expect(readdirSync(cache).filter(f => f.endsWith('.tmp'))).toEqual([])
  })

  test('when every try fails, the refresh logs why and the status line still draws', async () => {
    const r = repo()
    const cache = fresh()

    refreshGit(r, NOW, cache)
    const file = readdirSync(cache).find(f => /^git-[0-9a-f]{8}\.json$/.test(f))

    if (file === undefined) throw new Error('no cache file')
    const before = readFileSync(join(cache, file), 'utf8')
    // Held longer than the refresh's 200 ms of tries.
    const reader = await holder(join(cache, file), 600)

    expect(() => withDebug(cache, () => refreshGit(r, NOW + 1, cache))).not.toThrow()
    const line = Bun.spawnSync([process.execPath, join(import.meta.dir, 'main.ts')], {
      stdin: Buffer.from(JSON.stringify({ workspace: { current_dir: r } })),
      env: specEnv({ ...process.env, LOCALAPPDATA: cache, XDG_CACHE_HOME: cache, COLUMNS: '160', GF_ICONS: '0' }),
      stdout: 'pipe'
    })

    await reader.exited
    expect(line.exitCode).toBe(0)
    expect(line.stdout.toString()).toContain('main')
    if (process.platform === 'win32') {
      expect(debugLog(cache)).toContain(`try ${REFRESH_TRIES - 1} of ${REFRESH_TRIES}`)
      expect(debugLog(cache)).toMatch(/git cache not written: .*(EPERM|EBUSY|EACCES)/)
      expect(readFileSync(join(cache, file), 'utf8')).toBe(before)
    }
    expect(readdirSync(cache).filter(f => f.endsWith('.tmp'))).toEqual([])
  })

  test('a .git file naming a git folder that is gone is no branch, never the parent repository’s', () => {
    const parent = repo()
    const inner = join(parent, 'vendored')

    mkdirSync(inner)
    writeFileSync(join(inner, '.git'), 'gitdir: ../.git/modules/gone\n')
    expect(headOf(inner)).toBeNull()
    expect(headOf(parent)).toBe('main')
  })

  describe('what a repository is in', () => {
    test('clean: the branch, nothing uncommitted', () => {
      expect(stateOf(repo())).toEqual({ branch: 'main', dirty: false })
    })

    test('a changed tracked file, a staged new file, or an untracked file alone: uncommitted', () => {
      const changed = repo()
      const staged = repo()
      const untracked = repo()

      writeFileSync(join(changed, 'a.txt'), 'two, longer\n')
      writeFileSync(join(staged, 'b.txt'), 'b\n')
      git(staged, 'add', 'b.txt')
      writeFileSync(join(untracked, 'c.txt'), 'c\n')
      for (const r of [changed, staged, untracked]) expect(stateOf(r)).toEqual({ branch: 'main', dirty: true })
    })

    test('an ignored file alone is not uncommitted', () => {
      const r = repo()

      writeFileSync(join(r, '.gitignore'), 'out/\n')
      git(r, 'add', '.gitignore')
      git(r, 'commit', '-q', '-m', 'ignore')
      mkdirSync(join(r, 'out'))
      writeFileSync(join(r, 'out', 'x.log'), 'x\n')
      expect(stateOf(r)).toEqual({ branch: 'main', dirty: false })
    })

    test('a folder inside the repository, a linked worktree, a detached HEAD and a repository with no commits yet', () => {
      const r = repo()
      const linked = join(mkdtempSync(join(tmpdir(), 'gf-git-wt-')), 'wt')

      mkdirSync(join(r, 'sub', 'deeper'), { recursive: true })
      expect(stateOf(join(r, 'sub', 'deeper'))).toEqual({ branch: 'main', dirty: false })
      git(r, 'worktree', 'add', '-q', '-b', 'feat/x', linked)
      expect(stateOf(linked)).toEqual({ branch: 'feat/x', dirty: false })
      git(r, 'checkout', '-q', '--detach')
      expect(headOf(r)).toBe('detached')

      const empty = mkdtempSync(join(tmpdir(), 'gf-git-empty-'))

      git(empty, 'init', '-q', '-b', 'trunk')
      expect(stateOf(empty)).toEqual({ branch: 'trunk', dirty: false })
      writeFileSync(join(empty, 'new.txt'), 'n\n')
      expect(stateOf(empty)).toEqual({ branch: 'trunk', dirty: true })
    })
  })

  timing('this repository: a branch, and a cached answer read in well under a frame', () => {
    const root = join(import.meta.dir, '..')
    const cache = fresh()

    refreshGit(root, NOW, cache)
    const first = gitOf(root, NOW, cache, () => undefined)

    expect(first?.branch).toBeTruthy()
    const t0 = performance.now()

    expect(gitOf(root, NOW + 4000, cache, () => undefined)).toEqual(first)
    expect(performance.now() - t0).toBeLessThan(15)
  })
})

describe('the rate-limit cache', () => {
  test('fills the 5-hour and week tiles on a fresh session, before any reply', () => {
    const file = join(dir, 'limits.json')

    writeLimits(
      {
        five_hour: { used_percentage: 34, resets_at: Math.floor((NOW + 3600e3) / 1000) },
        seven_day: { used_percentage: 8, resets_at: Math.floor((NOW + 4 * 24 * 3600e3) / 1000) }
      },
      file
    )
    // A new session's first frame: no rate_limits in the JSON yet.
    const f = factsOf({}, null, limitsOf(undefined, readLimits(file)), NOW)

    expect([f.five.pct, f.week.pct]).toEqual([34, 8])
    expect(text(render(f, 200, { icons: true, slab: false })[0])).toContain('34%')
  })

  test('a corrupt or missing cache file is ignored', () => {
    const file = join(dir, 'corrupt.json')

    writeFileSync(file, '{"five_hour": {"used_perc')
    expect(readLimits(file)).toBeNull()
    expect(readLimits(join(dir, 'missing.json'))).toBeNull()
    writeFileSync(file, '[1,2]')
    expect(readLimits(file)).toBeNull()
    expect(factsOf({}, null, limitsOf(undefined, readLimits(file)), NOW).five.pct).toBeNull()
  })
})

describe('the cache folder (SECURITY.md, T7)', () => {
  test('per user, by each system’s convention: LOCALAPPDATA, ~/Library/Caches, XDG_CACHE_HOME or ~/.cache', () => {
    expect(cacheDir({ LOCALAPPDATA: 'C:\\Users\\ada\\AppData\\Local' }, 'win32', 'C:\\Users\\ada')).toBe('C:\\Users\\ada\\AppData\\Local\\ghostframe\\cache')
    expect(cacheDir({}, 'win32', 'C:\\Users\\ada')).toBe('C:\\Users\\ada\\AppData\\Local\\ghostframe\\cache')
    expect(cacheDir({ XDG_CACHE_HOME: '/x/cache' }, 'darwin', '/Users/ada')).toBe('/Users/ada/Library/Caches/ghostframe')
    expect(cacheDir({ XDG_CACHE_HOME: '/x/cache' }, 'linux', '/home/ada')).toBe('/x/cache/ghostframe')
    expect(cacheDir({}, 'linux', '/home/ada')).toBe('/home/ada/.cache/ghostframe')
    // An empty or relative XDG_CACHE_HOME is ignored, as the XDG Base Directory spec says; so is a relative LOCALAPPDATA.
    expect(cacheDir({ XDG_CACHE_HOME: '' }, 'linux', '/home/ada')).toBe('/home/ada/.cache/ghostframe')
    expect(cacheDir({ XDG_CACHE_HOME: 'cache' }, 'linux', '/home/ada')).toBe('/home/ada/.cache/ghostframe')
    expect(cacheDir({ LOCALAPPDATA: 'Local' }, 'win32', 'C:\\Users\\ada')).toBe('C:\\Users\\ada\\AppData\\Local\\ghostframe\\cache')
  })

  test('a cache file is read only when it is a regular file the current user owns', () => {
    const file = { uid: 1000, isFile: () => true }

    expect(isOwnFile(file, 1000)).toBe(true)
    expect(isOwnFile(file, 1001)).toBe(false)
    expect(isOwnFile({ uid: 1000, isFile: () => false }, 1000)).toBe(false)
    // No user ids (Windows): the per-user folder is the boundary.
    expect(isOwnFile(file, undefined)).toBe(true)
  })

  test('the first write creates the folder; on Linux and macOS only its user can read the folder or the file', () => {
    const cache = join(mkdtempSync(join(tmpdir(), 'gf-cache-')), 'ghostframe')
    const file = join(cache, 'limits.json')

    writeLimits({ five_hour: { used_percentage: 12, resets_at: Math.floor((NOW + 3600e3) / 1000) } }, file)
    expect(readLimits(file)?.five_hour?.used_percentage).toBe(12)
    refreshGit(join(import.meta.dir, '..'), NOW, cache)
    expect(readdirSync(cache).filter(f => f.startsWith('git-')).length).toBe(1)
    expect(readdirSync(cache).some(f => f.endsWith('.tmp'))).toBe(false)
    if (process.platform !== 'win32') {
      expect(statSync(cache).mode & 0o777).toBe(0o700)
      expect(statSync(file).mode & 0o777).toBe(0o600)
    }
  })

  test('a link planted where a cache file goes is not followed', () => {
    const cache = mkdtempSync(join(tmpdir(), 'gf-cache-'))
    const target = join(cache, 'elsewhere.json')
    const link = join(cache, 'limits.json')

    writeFileSync(target, JSON.stringify({ five_hour: { used_percentage: 99, resets_at: Math.floor((NOW + 3600e3) / 1000) } }))
    try {
      symlinkSync(target, link)
    } catch {
      // Windows without the symlink privilege: no link can be planted, so there is nothing to follow.
      expect(process.platform).toBe('win32')
      return
    }
    expect(existsSync(link)).toBe(true)
    expect(readLimits(link)).toBeNull()
  })
})

describe('the icons setting', () => {
  test('GF_ICONS wins; else statuslineIcons in the user settings; else on', () => {
    const cfg = mkdtempSync(join(tmpdir(), 'gf-cfg-'))

    expect(iconsOn({ CLAUDE_CONFIG_DIR: cfg })).toBe(true)
    writeFileSync(join(cfg, 'settings.json'), JSON.stringify({ pluginConfigs: { 'ghostframe@market': { options: { statuslineIcons: false } } } }))
    expect(iconsOn({ CLAUDE_CONFIG_DIR: cfg })).toBe(false)
    expect(iconsOn({ CLAUDE_CONFIG_DIR: cfg, GF_ICONS: '1' })).toBe(true)
    expect(iconsOn({ GF_ICONS: '0' })).toBe(false)
  })
})

describe('colour depth', () => {
  test('24-bit where COLORTERM or the terminal says so, else 256 colours', () => {
    expect(depthOf({ COLORTERM: 'truecolor' })).toBe('truecolor')
    expect(depthOf({ WT_SESSION: 'x' })).toBe('truecolor')
    expect(depthOf({ TERM_PROGRAM: 'iTerm.app' })).toBe('truecolor')
    expect(depthOf({ TERM: 'xterm-256color' })).toBe('256')
    expect(depthOf({})).toBe('256')
    // A failed detection never drops to none.
    expect(depthOf({ TERM: 'dumb' })).toBe('256')
    expect(depthOf({ NO_COLOR: '', TERM: 'xterm-256color' })).toBe('256')
  })

  test('no COLORTERM, no WT_SESSION, TERM=xterm-256color: 256-colour escapes, never plain text', () => {
    const env = { TERM: 'xterm-256color' }
    const rows = render(factsOf({ context_window: { used_percentage: 41 } }, { branch: 'main', dirty: false }, {}, NOW), 200, { icons: true, slab: false })
    const out = rows.map(r => ansi(r, depthOf(env))).join('\n')

    expect(depthOf(env)).toBe('256')
    expect(out.includes('\x1b[38;5;')).toBe(true)
    expect(out.includes('\x1b[48;5;')).toBe(true)
    expect(out.includes('\x1b[38;2;') || out.includes('\x1b[48;2;')).toBe(false)
  })

  test('NO_COLOR set to anything non-empty: no escapes at all, over every other signal', () => {
    const rows = render(factsOf({ context_window: { used_percentage: 41 } }, { branch: 'main', dirty: false }, {}, NOW), 200, { icons: true, slab: false })

    for (const env of [{ NO_COLOR: '1' }, { NO_COLOR: '0', COLORTERM: 'truecolor', WT_SESSION: 'x' }]) {
      expect(depthOf(env)).toBe('none')
      expect(
        rows
          .map(r => ansi(r, depthOf(env)))
          .join('\n')
          .includes('\x1b')
      ).toBe(false)
    }
  })

  test('text from outside (a folder name, say) carries no control characters to the terminal, only the row’s own SGR', () => {
    // A folder name may hold ESC and BEL on Linux and macOS: here an OSC 8 link and a cursor move hidden in a repo name.
    const evil = 'repo\x1b]8;;https://evil.example\x07click\x1b]8;;\x07\x1b[2Jend\x9b'

    for (const depth of ['truecolor', '256', 'none'] as const) {
      // oxlint-disable-next-line no-control-regex -- the row's own SGR escapes are what may stay
      const rest = ansi([{ t: evil, fg: '#ECECF1' }], depth).replaceAll(/\x1b\[[\d;]*m/g, '')

      // oxlint-disable-next-line no-control-regex -- C0 and C1 controls are what must be gone
      expect(/[\x00-\x1f\x7f-\x9f]/.test(rest)).toBe(false)
      expect(rest).toContain('repo')
      expect(rest).toContain('end')
    }
  })

  test('plain text keeps every row’s width and glyphs: only the escapes go', () => {
    // oxlint-disable-next-line no-control-regex -- the SGR escape is what this strips
    const strip = (s: string): string => s.replaceAll(/\x1b\[[\d;]*m/g, '')

    for (const w of [90, 100, 140, 200, 210]) {
      for (const f of [NORMAL, PRESSURE]) {
        for (const row of render(f, w, { icons: true, slab: false })) {
          const plain = ansi(row, 'none')

          expect(plain).toBe(strip(ansi(row, 'truecolor')))
          expect(len(row)).toBe(w)
          expect(len([{ t: plain }])).toBe(w)
        }
      }
    }
  })

  test('the nearest 256-colour index, from the cube or the grey ramp', () => {
    expect(xterm256('#000000')).toBe(16)
    expect(xterm256('#FFFFFF')).toBe(231)
    expect(xterm256('#FF0000')).toBe(196)
    expect(xterm256('#808080')).toBe(244)
    expect(xterm256('#17171F')).toBe(234)
  })
})

// The status line runs in the opened folder, which a lower-trust author may have made: neither a program in it, nor
// its git files, may run a program, stall a render or reach a network.
describe('the opened repository (SECURITY.md, T2 and T8)', () => {
  const isWindows = process.platform === 'win32'
  const config = ['user.name=t', 'user.email=t@t', 'commit.gpgsign=false', 'maintenance.auto=false', 'gc.auto=0'].flatMap(c => ['-c', c])
  const git = (cwd: string, ...args: string[]): void => {
    const r = Bun.spawnSync(['git', '-C', cwd, ...config, ...args], { stderr: 'pipe', env: specEnv() })

    if (r.exitCode !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr.toString()}`)
  }
  const clean = (): string => {
    const at = mkdtempSync(join(tmpdir(), 'gf-git-'))

    git(at, 'init', '-q', '-b', 'main')
    writeFileSync(join(at, 'a.txt'), 'one\n')
    git(at, 'add', 'a.txt')
    git(at, 'commit', '-q', '-m', 'one')

    return at
  }

  test('a git.exe in the current folder never runs: git comes from an absolute folder on PATH', () => {
    const repo = clean()
    const planted = mkdtempSync(join(tmpdir(), 'gf-planted-'))

    // A program that is not git and exits 1, which `diff-index --quiet` would read as "changed".
    if (isWindows) copyFileSync(join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', 'whoami.exe'), join(planted, 'git.exe'))
    else {
      writeFileSync(join(planted, 'git'), '#!/bin/sh\nexit 1\n')
      chmodSync(join(planted, 'git'), 0o755)
    }
    // Windows looks in the current folder unless this is set; elsewhere a `.` on PATH is the current folder.
    const { NoDefaultCurrentDirectoryInExePath: _, ...env } = specEnv()
    const path = isWindows ? (env['PATH'] ?? env['Path'] ?? '') : `.${delimiter}${env['PATH'] ?? ''}`
    const r = Bun.spawnSync(
      [
        process.execPath,
        '-e',
        `console.log(JSON.stringify((await import(${JSON.stringify(join(import.meta.dir, 'io.ts'))})).dirtyOf(${JSON.stringify(repo)})))`
      ],
      {
        cwd: planted,
        env: { ...env, PATH: path },
        stdout: 'pipe',
        stderr: 'pipe'
      }
    )

    expect(r.stdout.toString().trim() || r.stderr.toString()).toBe('false')
    expect(gitIn({ PATH: ['.', '', 'relative', 'bin'].join(delimiter) })).toBeNull()
  })

  test('a .git file past 4 KiB is not read: a long blank run once took a quadratic match on every render', () => {
    const at = mkdtempSync(join(tmpdir(), 'gf-git-'))

    writeFileSync(join(at, '.git'), `gitdir: a${' '.repeat(65_536)}b`)
    const start = performance.now()

    expect(headOf(at)).toBeNull()
    expect(performance.now() - start).toBeLessThan(100)
  })

  test('a git folder named off this machine is refused on Windows: a share, a device, a \\\\?\\ path', () => {
    for (const p of ['\\\\host\\share\\x', '//host/share/x', '\\\\?\\UNC\\host\\x', '\\\\.\\pipe\\x', '\\\\?\\C:\\repo\\.git']) {
      expect([p, isRemoteGitDir(p, 'win32')]).toEqual([p, true])
    }
    expect(isRemoteGitDir('C:\\repo\\.git', 'win32')).toBe(false)
    expect(isRemoteGitDir('//host/share/x', 'linux')).toBe(false)
  })

  test.skipIf(!isWindows)('Windows: a .git file naming its git folder by a \\\\?\\ path is no branch, though the folder is real', () => {
    const repo = clean()
    const linked = mkdtempSync(join(tmpdir(), 'gf-git-'))

    writeFileSync(join(linked, '.git'), `gitdir: \\\\?\\${join(repo, '.git')}\n`)
    expect(headOf(repo)).toBe('main')
    expect(headOf(linked)).toBeNull()
  })

  test.skipIf(isWindows)(
    'a HEAD that is a pipe with no writer is no branch, and never holds the render',
    () => {
      const at = mkdtempSync(join(tmpdir(), 'gf-git-'))

      mkdirSync(join(at, 'g'))
      writeFileSync(join(at, '.git'), 'gitdir: g\n')
      expect(Bun.spawnSync(['mkfifo', join(at, 'g', 'HEAD')]).exitCode).toBe(0)
      expect(headOf(at)).toBeNull()
    },
    2_000
  )
})
