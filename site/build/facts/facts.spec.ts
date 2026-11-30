import { describe, expect, test } from 'bun:test'
import { cpSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkFacts, readFacts } from './facts'

const fixture = join(import.meta.dir, '..', 'site-data', 'fixtures', 'repo')

function repoWith(change: (root: string) => void): string {
  const root = mkdtempSync(join(tmpdir(), 'facts-'))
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
      '/ghostframe-statusline install'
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
        '`/plugin install ghostframe@ghostframe`\n\nThe third command adds the status line; it needs\n[Bun](https://bun.sh) or [Node](https://nodejs.org) 22.3 or newer, nothing else does:\n'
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
