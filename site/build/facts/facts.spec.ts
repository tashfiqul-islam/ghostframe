import { afterAll, describe, expect, test } from 'bun:test'
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { checkFacts, readFacts } from './facts'
import { removeTemp, tempDir } from '../../tests/temp-dir'

afterAll(removeTemp)

const fixture = join(import.meta.dir, '..', 'site-data', 'fixtures', 'repo')
const readme = (): string => readFileSync(join(fixture, 'README.md'), 'utf8')
const compatibility = (): string => readFileSync(join(fixture, 'docs/guide/compatibility.md'), 'utf8')

function repoWith(change: (root: string) => void): string {
  const root = tempDir('facts-')
  cpSync(fixture, root, { recursive: true })
  change(root)
  return root
}

describe('readFacts', () => {
  test('reads the version and the supported Claude Code range from plugin.json', () => {
    const facts = readFacts(fixture)
    expect({ version: facts.version, range: facts.claudeCode }).toEqual({ version: '1.0.0', range: { from: '2.1.329', below: '2.2.0' } })
  })

  test('reads the install commands from the README', () => {
    expect(readFacts(fixture).commands).toEqual([
      '/plugin marketplace add tashfiqul-islam/ghostframe',
      '/plugin install ghostframe@ghostframe',
      '/ghostframe-statusline install',
      '/ghostframe-statusline uninstall'
    ])
  })

  test('reads a command fenced inside a numbered step, as README.md:73-83 writes them', () => {
    const steps = '1. ```text\n   /plugin install ghostframe@ghostframe\n   ```\n\n3. ```text\n   /ghostframe-statusline install\n   ```\n'
    const root = repoWith(r =>
      writeFileSync(
        join(r, 'README.md'),
        readme()
          .replace(/```text\n[\s\S]*?```\n/, steps)
          .replace('`/ghostframe-statusline install`', 'it')
      )
    )
    expect(readFacts(root).commands).toEqual(['/plugin install ghostframe@ghostframe', '/ghostframe-statusline install', '/ghostframe-statusline uninstall'])
  })

  test('reads commands only from code, and none from a shell comment', () => {
    // README.md:162: a shell line whose comment names a command with words after it.
    const shell = [
      '```sh',
      'claude plugin install ghostframe@ghostframe',
      'claude plugin update ghostframe@ghostframe       # then /ghostframe-statusline install again',
      '```',
      '',
      'In prose, /plugin install elsewhere@nowhere is not a command.',
      ''
    ].join('\n')
    const root = repoWith(r => writeFileSync(join(r, 'README.md'), `${readme()}\n${shell}`))
    expect(readFacts(root).commands).toEqual([
      '/plugin marketplace add tashfiqul-islam/ghostframe',
      '/plugin install ghostframe@ghostframe',
      '/ghostframe-statusline install',
      '/ghostframe-statusline uninstall'
    ])
  })

  test('names the plugin install command, the one the landing page shows', () => {
    expect(readFacts(fixture).installCommand).toBe('/plugin install ghostframe@ghostframe')
  })

  test('fails when the README gives no /plugin install command', () => {
    const root = repoWith(r => writeFileSync(join(r, 'README.md'), '# ghostframe\n\nRun `/ghostframe-statusline install`.\n'))
    expect(() => readFacts(root)).toThrow('fact "installCommand": README.md gives no /plugin install command')
  })

  test('fails, naming the fact and its source, when plugin.json has no version', () => {
    const root = repoWith(r => writeFileSync(join(r, '.claude-plugin/plugin.json'), '{ "engines": { "claude-code": ">=2.1.329 <2.2.0" } }'))
    expect(() => readFacts(root)).toThrow('fact "version": .claude-plugin/plugin.json has no "version"')
  })

  test('fails when the Claude Code range is not a floor and a ceiling', () => {
    const root = repoWith(r => writeFileSync(join(r, '.claude-plugin/plugin.json'), '{ "version": "1.0.0", "engines": { "claude-code": "^2.1.329" } }'))
    expect(() => readFacts(root)).toThrow('fact "claudeCode": .claude-plugin/plugin.json engines["claude-code"] is "^2.1.329", not ">=x.y.z <x.y.z"')
  })
})

describe('readFacts, repository and licence', () => {
  test('reads the repository and the licence from plugin.json', () => {
    const facts = readFacts(fixture)
    expect({ repository: facts.repository, licence: facts.licence }).toEqual({
      repository: 'https://github.com/tashfiqul-islam/ghostframe',
      licence: 'MIT'
    })
  })

  test('fails, naming the fact and its source, when plugin.json has no repository', () => {
    const root = repoWith(r =>
      writeFileSync(join(r, '.claude-plugin/plugin.json'), '{ "version": "1.0.0", "license": "MIT", "engines": { "claude-code": ">=2.1.329 <2.2.0" } }')
    )
    expect(() => readFacts(root)).toThrow('fact "repository": .claude-plugin/plugin.json has no "repository"')
  })

  test.each([
    'git@github.com:tashfiqul-islam/ghostframe.git',
    'https://github.com/tashfiqul-islam/ghostframe.git',
    'https://github.com/tashfiqul-islam',
    'https://github.com/tashfiqul-islam/ghostframe/',
    'https://github.com/tashfiqul-islam/ghostframe/tree/main',
    'https://github.com.evil.example/a/b'
  ])('fails when the repository is %s, not https://github.com/<owner>/<repo>', repository => {
    const root = repoWith(r =>
      writeFileSync(
        join(r, '.claude-plugin/plugin.json'),
        JSON.stringify({ version: '1.0.0', repository, license: 'MIT', engines: { 'claude-code': '>=2.1.329 <2.2.0' } })
      )
    )
    expect(() => readFacts(root)).toThrow(
      `fact "repository": .claude-plugin/plugin.json "repository" is ${JSON.stringify(repository)}, not https://github.com/<owner>/<repo>`
    )
  })

  test('fails, naming the fact and its source, when plugin.json has no license', () => {
    const root = repoWith(r =>
      writeFileSync(
        join(r, '.claude-plugin/plugin.json'),
        '{ "version": "1.0.0", "repository": "https://github.com/tashfiqul-islam/ghostframe", "engines": { "claude-code": ">=2.1.329 <2.2.0" } }'
      )
    )
    expect(() => readFacts(root)).toThrow('fact "licence": .claude-plugin/plugin.json has no "license"')
  })
})

describe('readFacts, eye thresholds', () => {
  test("reads the eye thresholds from the status line's own tone rule", () => {
    expect(readFacts(fixture).eyeThresholds).toEqual({ busy: 60, hot: 85 })
  })

  test('fails, naming the file, when the tone rule no longer reads as two thresholds', () => {
    const root = repoWith(r => writeFileSync(join(r, 'statusline/render.ts'), 'const toneOf = (p: number): Tone => pick(p)\n'))
    expect(() => readFacts(root)).toThrow('fact "eyeThresholds": statusline/render.ts has no toneOf of the form p < N ? calm : p < M ? warm : hot')
  })
})

describe('readFacts, what the status line needs', () => {
  test('reads it from the README sentence, Markdown links reduced to their text', () => {
    expect(readFacts(fixture).statusLineNeeds).toBe('Bun')
  })

  test('reads the longer form across the line break', () => {
    const root = repoWith(r =>
      writeFileSync(
        join(r, 'README.md'),
        readme().replace('it needs\n[Bun](https://bun.sh), nothing', 'it needs\n[Bun](https://bun.sh) or [Node](https://nodejs.org) 22.3 or newer, nothing')
      )
    )
    expect(readFacts(root).statusLineNeeds).toBe('Bun or Node 22.3 or newer')
  })

  test('fails, naming the file, when the README no longer says it', () => {
    const root = repoWith(r => writeFileSync(join(r, 'README.md'), '`/plugin install ghostframe@ghostframe`\n\nThe status line needs Bun.\n'))
    expect(() => readFacts(root)).toThrow(
      'fact "statusLineNeeds": README.md has no sentence "The third command adds the status line; it needs ..., nothing else does"'
    )
  })
})

describe('readFacts, the status line commands', () => {
  test('reads the status line command', () => {
    expect(readFacts(fixture).statusLineCommand).toBe('/ghostframe-statusline install')
  })

  test('fails when the README gives no /ghostframe-statusline install command', () => {
    const root = repoWith(r => writeFileSync(join(r, 'README.md'), readme().replace('`/ghostframe-statusline install`', '`/ghostframe-statusline setup`')))
    expect(() => readFacts(root)).toThrow('fact "statusLineCommand": README.md gives no /ghostframe-statusline install command')
  })

  test('reads the undo command', () => {
    expect(readFacts(fixture).undoCommand).toBe('/ghostframe-statusline uninstall')
  })

  test('fails when the README no longer says how to uninstall', () => {
    const root = repoWith(r => writeFileSync(join(r, 'README.md'), readme().replace('To uninstall, run', 'To remove it, run')))
    expect(() => readFacts(root)).toThrow('fact "undoCommand": README.md has no sentence "To uninstall, run `/...`"')
  })
})

describe('readFacts, what README says a terminal needs', () => {
  test('reads the pane widths, colour and icons option', () => {
    const facts = readFacts(fixture)
    expect({ paneWidths: facts.paneWidths, colour: facts.colour, iconsOption: facts.iconsOption }).toEqual({
      paneWidths: { oneLine: 90, full: 140 },
      colour: { depth: '24-bit', fallback: 256, noColor: true },
      iconsOption: 'Status line icons'
    })
  })

  test('fails when the README no longer says from which width the status line draws two rows', () => {
    const root = repoWith(r => writeFileSync(join(r, 'README.md'), readme().replace('draws two rows from 90', 'draws two rows when it fits')))
    expect(() => readFacts(root)).toThrow('fact "paneWidths": README.md has no sentence "The status line draws two rows from N"')
  })

  test('fails when the renderer no longer names its wide width', () => {
    const root = repoWith(r =>
      writeFileSync(join(r, 'statusline/render.ts'), "const toneOf = (p: number): Tone => (p < 60 ? 'calm' : p < 85 ? 'warm' : 'hot')\n")
    )
    expect(() => readFacts(root)).toThrow('fact "paneWidths": statusline/render.ts has no "export const WIDE_W = N"')
  })

  test('fails when the README no longer says the colour fallback', () => {
    const root = repoWith(r => writeFileSync(join(r, 'README.md'), readme().replace('falls back to 256 colours', 'falls back to 16 colours')))
    expect(() => readFacts(root)).toThrow(
      'fact "colour": README.md has no sentence "True colour is best; the status line falls back to 256 colours and honours `NO_COLOR`"'
    )
  })

  test('fails when the README no longer names the icons option', () => {
    const root = repoWith(r => writeFileSync(join(r, 'README.md'), readme().replace('or turn **Status line icons** off', 'or set GF_ICONS=0')))
    expect(() => readFacts(root)).toThrow('fact "iconsOption": README.md has no sentence "or turn **<option>** off"')
  })
})

describe('readFacts, privacy', () => {
  test('reads the privacy statement', () => {
    expect(readFacts(fixture).privacy).toEqual({
      statement: 'ghostframe runs inside your own Claude Code session, makes no network requests, and never reads, stores or sends your credentials.'
    })
  })

  test('fails when the README no longer says it makes no network requests', () => {
    const root = repoWith(r => writeFileSync(join(r, 'README.md'), readme().replace('makes no network requests', 'keeps to itself')))
    expect(() => readFacts(root)).toThrow('fact "privacy": README.md has no "**Private by design.**" sentence saying it "makes no network requests"')
  })

  test('fails when a hook opens the network', () => {
    const root = repoWith(r => writeFileSync(join(r, 'hooks/x.ts'), "await fetch('https://example.com')\n"))
    expect(() => readFacts(root)).toThrow('fact "privacy": hooks/x.ts:1 opens the network')
  })

  test.each([
    ['statusline/net.ts', "import { connect } from 'node:net'"],
    ['statusline/deep/http.ts', "import https from 'https'"],
    ['hooks/cockpit/socket.tsx', 'const ws = new WebSocket(url)'],
    ['hooks/listen.ts', 'Bun.listen({ port: 0 })'],
    ['hooks/dial.ts', 'await Bun.connect({ hostname, port })'],
    ['hooks/load.ts', "const { request } = await import('node:http')"],
    ['statusline/dgram.ts', "const dgram = require('node:dgram')"],
    ['statusline/tls.ts', "import tls from 'node:tls'"],
    ['hooks/serve.ts', 'Bun.serve({ fetch: handle })'],
    ['statusline/udp.ts', 'const socket = await Bun.udpSocket({})'],
    ['hooks/xhr.ts', 'const request = new XMLHttpRequest()'],
    ['statusline/undici.ts', "import { request } from 'undici'"],
    // A network tool started as a child process opens the network as surely (fix wave item 28).
    ['hooks/curl.ts', "const run = Bun.spawn(['curl', '-s', url])"],
    ['statusline/wget.ts', "spawnSync('wget', [url])"],
    ['hooks/gh.ts', "execSync('gh api repos/x/y')"],
    ['hooks/shell.ts', 'await Bun.$`curl -s ${url}`'],
    ['hooks/spaced.ts', "await fetch ('https://example.com')"],
    // And in JavaScript as in TypeScript.
    ['hooks/plain.js', "await fetch('https://example.com')"],
    ['statusline/module.mjs', "import http from 'node:http'"],
    ['hooks/common.cjs', "const net = require('net')"]
  ])('fails when %s opens the network', (path, line) => {
    const root = repoWith(r => {
      mkdirSync(dirname(join(r, path)), { recursive: true })
      writeFileSync(join(r, path), `// one line before\n${line}\n`)
    })
    expect(() => readFacts(root)).toThrow(`fact "privacy": ${path}:2 opens the network`)
  })

  test('leaves a child process that is no network tool alone', () => {
    const root = repoWith(r => writeFileSync(join(r, 'hooks/x.ts'), "Bun.spawn(['git', 'status'])\nexecSync('bun --version')\n"))
    expect(readFacts(root).privacy.statement).toContain('makes no network requests')
  })

  test('leaves a URL string and a word like prefetch alone', () => {
    const root = repoWith(r => writeFileSync(join(r, 'hooks/x.ts'), "const docs = 'https://code.claude.com'\nprefetch(rows)\n"))
    expect(readFacts(root).privacy.statement).toContain('makes no network requests')
  })
})

describe('readFacts, the pane dock widths', () => {
  test('reads the widths the pane docks from, in fullscreen and after /cockpit', () => {
    expect(readFacts(fixture).paneDock).toEqual({ full: 144, afterCockpit: 110 })
  })

  test('fails when the README no longer says from which width the pane docks', () => {
    const root = repoWith(r => writeFileSync(join(r, 'README.md'), readme().replace('The pane docks from 144 columns', 'The pane docks when it fits')))
    expect(() => readFacts(root)).toThrow('fact "paneDock": README.md has no sentence "The pane docks from N columns, or from M after `/cockpit`"')
  })
})

describe('readFacts, compatibility', () => {
  test('reads compatibility marks, and the Notes of the terminals table', () => {
    expect(readFacts(fixture).compatibility).toEqual([
      { surface: 'Windows', mark: 'TESTED' },
      { surface: 'Linux', mark: 'CI ONLY' },
      { surface: 'macOS', mark: 'CI ONLY' },
      {
        surface: 'Windows Terminal (PowerShell, cmd)',
        mark: 'TESTED',
        note: 'Tested live. Fragments after a fast redraw: set `CLAUDE_CODE_ALT_SCREEN_FULL_REPAINT=1`.'
      },
      { surface: 'macOS Terminal.app', mark: 'UNTESTED', note: 'Untested. `Fn`-drag for a native selection.' },
      { surface: 'iTerm2, WezTerm, Ghostty, kitty', mark: 'UNTESTED', note: 'Untested. iTerm2: turn on mouse reporting; not in `tmux -CC`.' },
      { surface: 'Linux terminals (GNOME, Konsole, foot…)', mark: 'UNTESTED', note: 'Untested live, apart from the WSL checks.' },
      {
        surface: 'VS Code and Cursor integrated terminals',
        mark: 'UNTESTED',
        note: 'Untested. The editor may take `ctrl+x` (Cut) and other chords before the terminal sees them.'
      },
      { surface: 'JetBrains IDE terminals', mark: 'UNTESTED', note: "Untested. Claude Code handles this terminal's scrolling itself." },
      {
        surface: 'Terminal-hosting tools such as Orca',
        mark: 'UNTESTED',
        note: 'Untested. They run the real `claude` binary in their own terminal panes, so ghostframe loads as it does anywhere else.'
      },
      { surface: 'OpenCode, Codex, Cline, OpenClaw or Goose', mark: 'DOES NOT RUN' }
    ])
    // The systems and the agent tools have no Notes column: their rows carry no note at all.
    expect(
      readFacts(fixture)
        .compatibility.filter(row => !('note' in row))
        .map(row => row.surface)
    ).toEqual(['Windows', 'Linux', 'macOS', 'OpenCode, Codex, Cline, OpenClaw or Goose'])
  })

  test('fails loudly on a mark it does not know', () => {
    const root = repoWith(r => writeFileSync(join(r, 'docs/guide/compatibility.md'), compatibility().replace('Untested. `Fn`-drag', 'Mostly fine. `Fn`-drag')))
    expect(() => readFacts(root)).toThrow(
      'fact "compatibility": docs/guide/compatibility.md row "macOS Terminal.app" says "Mostly fine. `Fn`-drag for a native selection.", not Tested live, In CI or Untested'
    )
  })

  test("fails when a system's Cockpit and status line columns disagree", () => {
    const root = repoWith(r =>
      writeFileSync(
        join(r, 'docs/guide/compatibility.md'),
        compatibility().replace('| Tested live, and in CI                        |', '| In CI                                         |')
      )
    )
    expect(() => readFacts(root)).toThrow('fact "compatibility": docs/guide/compatibility.md row "Windows" marks TESTED and CI ONLY')
  })

  test('fails when a table is gone', () => {
    const root = repoWith(r => writeFileSync(join(r, 'docs/guide/compatibility.md'), compatibility().replace('## Terminals', '## Where it runs')))
    expect(() => readFacts(root)).toThrow('fact "compatibility": docs/guide/compatibility.md has no table under "## Terminals"')
  })

  test('fails when the guide no longer says which agent tools it does not run in', () => {
    const root = repoWith(r =>
      writeFileSync(join(r, 'docs/guide/compatibility.md'), compatibility().replace('does not run in other agent tools', 'stays out of other agent tools'))
    )
    expect(() => readFacts(root)).toThrow(
      'fact "compatibility": docs/guide/compatibility.md has no sentence "ghostframe does not run in other agent tools such as ...:"'
    )
  })
})

describe('checkFacts', () => {
  const facts = readFacts(fixture)

  test('passes a page whose versions and commands are all facts', () => {
    const html = '<p>v1.0.0 runs on Claude Code 2.1.329 up to 2.2.0.</p><code>/plugin install ghostframe@ghostframe</code>'
    expect(checkFacts(html, facts)).toEqual([])
  })

  test('names a version the repository does not state', () => {
    expect(checkFacts('<a class="chip">v1.0.1</a>', facts)).toEqual(['version 1.0.1 is not a fact (known: 1.0.0, 2.1.329, 2.2.0)'])
  })

  test('ignores the demo, whose scripted session is not a statement about ghostframe', () => {
    expect(checkFacts('<section data-demo><pre>CI was on Bun 1.4.1</pre></section><p>v1.0.0</p>', facts)).toEqual([])
  })

  test('passes a marked element that holds exactly what the README says the status line needs', () => {
    expect(checkFacts('<p>It needs <span data-fact="status-line-needs">Bun</span>.</p>', facts)).toEqual([])
  })

  test('names a marked element that disagrees with the README', () => {
    expect(checkFacts('<p><span data-fact="status-line-needs">Bun or Node 22.3 or newer</span></p>', facts)).toEqual([
      'status-line-needs says "Bun or Node 22.3 or newer", the README says "Bun"'
    ])
  })

  test.each(['Bun', 'Node', 'Node.js', 'Deno'])('names %s written outside the marked element', runtime => {
    expect(checkFacts(`<p>The status line needs ${runtime}.</p>`, facts)).toEqual([
      `"${runtime}" names a runtime outside a data-fact="status-line-needs" element; the README says the status line needs "Bun"`
    ])
  })

  test('leaves the demo and lower-case words alone', () => {
    expect(checkFacts('<section data-demo><pre>bun test, Bun 1.4</pre></section><p>a node in a tree</p>', facts)).toEqual([])
  })

  test('leaves quoted history alone: release notes may name the runtimes a change was about', () => {
    expect(checkFacts('<ul data-quoted><li>run it on Bun or on Node 22.3</li></ul>', facts)).toEqual([])
  })

  test('still names a runtime written next to quoted history, outside it', () => {
    expect(checkFacts('<ul data-quoted><li>Node</li></ul><p>Needs Bun.</p>', facts)).toEqual([
      '"Bun" names a runtime outside a data-fact="status-line-needs" element; the README says the status line needs "Bun"'
    ])
  })

  test('still holds a marked element inside quoted history to the README', () => {
    expect(checkFacts('<ul data-quoted><li><span data-fact="status-line-needs">Node</span></li></ul>', facts)).toEqual([
      'status-line-needs says "Node", the README says "Bun"'
    ])
  })

  test("leaves a dependency's version in quoted history alone", () => {
    expect(checkFacts('<ul data-quoted><li>bump fontkit to 3.0.0</li></ul>', facts)).toEqual([])
  })

  test('leaves a command in quoted history alone', () => {
    expect(checkFacts('<ul data-quoted><li><code>/plugin install ghostframe</code></li></ul>', facts)).toEqual([])
  })

  test('still names an unknown version stated next to quoted history, outside it', () => {
    expect(checkFacts('<ul data-quoted><li>3.0.0</li></ul><p>v3.0.0 is out.</p>', facts)).toEqual([
      'version 3.0.0 is not a fact (known: 1.0.0, 2.1.329, 2.2.0)'
    ])
  })

  test('names a command the README does not give', () => {
    expect(checkFacts('<code>/plugin install ghostframe</code>', facts)).toEqual(['command "/plugin install ghostframe" is not in the README'])
  })
})
