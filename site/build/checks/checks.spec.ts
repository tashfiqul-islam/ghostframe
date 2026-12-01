import { afterAll, describe, expect, test } from 'bun:test'
import { randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { BRAND_FILES } from '../site-data/site-data'
import { checkSite } from './checks'
import { removeTemp, tempDir } from '../../tests/temp-dir'

afterAll(removeTemp)

const repo = join(import.meta.dir, '..', 'site-data', 'fixtures', 'repo')

/** A throwaway site/ folder: `files` maps a path inside it to its content. */
function siteWith(files: Record<string, string | Buffer>): string {
  const root = tempDir('site-')
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), content)
  }
  return root
}

const brand = (path: string) => readFileSync(join(repo, 'docs/design/brand', path))
const shipped = Object.fromEntries(BRAND_FILES.map(p => [`public/brand/${p}`, brand(p)]))

const pages = {
  'dist/index.html': '<h1>ghostframe</h1><p>v1.0.0</p><code>/plugin install ghostframe@ghostframe</code>',
  'dist/_headers': "/*\n  Content-Security-Policy: default-src 'self'\n",
  'src/styles/tokens.css': ':root { --gold: #ffc83d; }',
  'src/page/a.css': '.a { color: var(--gold); }'
}
const clean = { ...pages, ...shipped }

describe('checkSite', () => {
  test('finds nothing on a clean site', () => {
    expect(checkSite({ site: siteWith(clean), repo })).toEqual([])
  })

  test('fails on a site with no dist/ rather than passing with nothing to check', () => {
    const { ['dist/index.html']: _page, ['dist/_headers']: _headers, ...rest } = clean
    expect(() => checkSite({ site: siteWith(rest), repo })).toThrow(/no .*dist: run the build first/)
  })

  test('names the page that states a wrong fact', () => {
    const site = siteWith({ ...clean, 'dist/releases/index.html': '<a>v1.0.1</a>' })
    expect(checkSite({ site, repo })).toEqual(['dist/releases/index.html: version 1.0.1 is not a fact (known: 1.0.0, 2.1.329, 2.2.0)'])
  })

  test('names the page that leaks an internal name', () => {
    const site = siteWith({ ...clean, 'dist/index.html': '<p>Cockpit v8 lands in phase 5; see the spec (7.14).</p>' })
    expect(checkSite({ site, repo })).toEqual([
      'dist/index.html: internal name "v8"',
      'dist/index.html: internal name "phase 5"',
      'dist/index.html: internal name "(7.14)"'
    ])
  })

  test('names a bare spec section number: §9, § 4.2, section 4.2, Section 10', () => {
    const site = siteWith({ ...clean, 'dist/index.html': '<p>As §9 says, and § 4.2, see section 4.2 and Section 10.</p><p>A section of the page.</p>' })
    expect(checkSite({ site, repo })).toEqual([
      'dist/index.html: internal name "§9"',
      'dist/index.html: internal name "§ 4.2"',
      'dist/index.html: internal name "section 4.2"',
      'dist/index.html: internal name "Section 10"'
    ])
  })

  test('names an internal name or a wrong fact in a text file the build writes, such as llms.txt', () => {
    const site = siteWith({ ...clean, 'dist/llms.txt': '# ghostframe\n\nVersion 1.0.1, built in phase 5.\n' })
    expect(checkSite({ site, repo })).toEqual([
      'dist/llms.txt: version 1.0.1 is not a fact (known: 1.0.0, 2.1.329, 2.2.0)',
      'dist/llms.txt: internal name "phase 5"'
    ])
  })

  test('names a literal runtime in llms.txt, which is read as a page', () => {
    const site = siteWith({ ...clean, 'dist/llms.txt': '# ghostframe\n\nThe status line needs Node 22.3 or newer.\n' })
    expect(checkSite({ site, repo })).toEqual([
      'dist/llms.txt: "Node" names a runtime outside a data-fact="status-line-needs" element; the README says the status line needs "Bun"'
    ])
  })

  test("reads the landing page's Markdown copy, index.md, as a page: a wrong fact or an internal name in it is a finding", () => {
    const site = siteWith({ ...clean, 'dist/index.md': '# ghostframe\n\nVersion 1.0.1, built in phase 5.\n' })
    expect(checkSite({ site, repo })).toEqual([
      'dist/index.md: version 1.0.1 is not a fact (known: 1.0.0, 2.1.329, 2.2.0)',
      'dist/index.md: internal name "phase 5"'
    ])
  })

  test("a text file names the runtime with no finding where it says the README's own words for what the status line needs", () => {
    const site = siteWith({ ...clean, 'dist/llms.txt': '# ghostframe\n\nThe status line needs Bun; nothing else does.\n', 'dist/index.md': '- Needs: Bun\n' })
    expect(checkSite({ site, repo })).toEqual([])
  })

  test("a command in a text file's code span is checked against the README, as a page's <code> is", () => {
    const site = siteWith({ ...clean, 'dist/index.md': 'Run `/plugin install ghostframe@ghostframe`, then `/plugin install other`.\n' })
    expect(checkSite({ site, repo })).toEqual(['dist/index.md: command "/plugin install other" is not in the README'])
  })

  // Plan ruling 13: the release notes' Markdown copy marks quoted history with two comment lines.
  test('a quoted block in a Markdown page is quoted history', () => {
    const quoted = siteWith({ ...clean, 'dist/releases/index.md': '# Notes\n\n<!-- quoted -->\n\n- **deps:** bump fontkit to 3.0.0\n\n<!-- /quoted -->\n' })
    expect(checkSite({ site: quoted, repo })).toEqual([])
    const outside = siteWith({ ...clean, 'dist/releases/index.md': '# Notes\n\n- **deps:** bump fontkit to 3.0.0\n' })
    expect(checkSite({ site: outside, repo })).toEqual(['dist/releases/index.md: version 3.0.0 is not a fact (known: 1.0.0, 2.1.329, 2.2.0)'])
  })

  test('an unmatched quoted marker in a Markdown page fails, naming the file', () => {
    for (const body of ['<!-- quoted -->\nbump fontkit\n', 'bump fontkit\n<!-- /quoted -->\n', '<!-- quoted -->\n<!-- quoted -->\n<!-- /quoted -->\n']) {
      const site = siteWith({ ...clean, 'dist/releases/index.md': body })
      expect(() => checkSite({ site, repo })).toThrow(/releases[\\/]index\.md: unmatched <!-- \/?quoted --> marker/)
    }
  })

  test('`@v2` in an action ref is not an internal name', () => {
    const site = siteWith({ ...clean, 'dist/index.html': '<section data-demo><pre>uses: oven-sh/setup-bun@v2</pre></section><p>Cockpit v8</p>' })
    expect(checkSite({ site, repo })).toEqual(['dist/index.html: internal name "v8"'])
  })

  // A Cockpit feature crop as Features.astro renders it (plan ruling 3): the story may name a runtime and a version.
  const crop =
    '<pre translate="no"><span class="bright">CI was on Bun 1.4.1.</span> The runner was old.\n<span class="dim">▸ shell  </span>bun test hooks/width</pre>'

  test('a feature crop inside [data-demo] names a runtime and a version with no finding', () => {
    const site = siteWith({ ...clean, 'dist/index.html': `<section id="cockpit"><div class="crop" data-demo>${crop}</div></section>` })
    expect(checkSite({ site, repo })).toEqual([])
  })

  test('the same crop outside [data-demo] is a statement: its runtime and version are findings', () => {
    const site = siteWith({ ...clean, 'dist/index.html': `<section id="cockpit"><div class="crop">${crop}</div></section>` })
    expect(checkSite({ site, repo })).toEqual([
      'dist/index.html: version 1.4.1 is not a fact (known: 1.0.0, 2.1.329, 2.2.0)',
      'dist/index.html: "Bun" names a runtime outside a data-fact="status-line-needs" element; the README says the status line needs "Bun"'
    ])
  })

  test('names an internal name inside the demo too: the demo is a story, but its words still ship', () => {
    const site = siteWith({ ...clean, 'dist/index.html': '<section data-demo><pre>Cockpit v8 plays</pre></section>' })
    expect(checkSite({ site, repo })).toEqual(['dist/index.html: internal name "v8"'])
  })

  test('reads no prose check into the release notes, which quote history', () => {
    const notes = '<ul data-quoted><li>bump fontkit to 3.0.0</li><li>run it on Bun or on Node 22.3, from phase 5</li></ul>'
    expect(checkSite({ site: siteWith({ ...clean, 'dist/releases/index.html': notes }), repo })).toEqual([])
  })

  test('reads only page text for internal names, not inline styles or scripts', () => {
    const site = siteWith({
      ...clean,
      'dist/index.html': '<style>.wide[data-astro-cid-v434x]{display:none}</style><script>const v2 = 1</script><p>ghostframe</p>'
    })
    expect(checkSite({ site, repo })).toEqual([])
  })

  test('names hand-written JavaScript anywhere in site/ except the build output and installed packages', () => {
    const site = siteWith({
      ...clean,
      'src/page/old.js': '',
      'tests/helper.mjs': '',
      'build/x.cjs': '',
      'src/Island.jsx': '',
      'dist/_astro/page.abc123.js': '',
      'node_modules/pkg/index.js': '',
      '.astro/content.js': ''
    })
    expect(checkSite({ site, repo })).toEqual([
      'build/x.cjs: hand-written JavaScript; the site is TypeScript only (ADR 0023)',
      'src/Island.jsx: hand-written JavaScript; the site is TypeScript only (ADR 0023)',
      'src/page/old.js: hand-written JavaScript; the site is TypeScript only (ADR 0023)',
      'tests/helper.mjs: hand-written JavaScript; the site is TypeScript only (ADR 0023)'
    ])
  })

  test('names a stylesheet that uses a token tokens.css does not declare', () => {
    const site = siteWith({ ...clean, 'src/page/b.astro': '<style>.b { color: var(--golden); }</style>' })
    expect(checkSite({ site, repo })).toEqual(['src/page/b.astro: undeclared token --golden'])
  })

  test('names a :hover rule outside the fine-pointer query, and passes one inside it', () => {
    const site = siteWith({
      ...clean,
      'src/page/b.astro': '<style>.b:hover { color: var(--gold); } @media (hover: hover) and (pointer: fine) { .c:hover { color: var(--gold); } }</style>'
    })
    expect(checkSite({ site, repo })).toEqual(['src/page/b.astro: .b:hover outside @media (hover: hover) and (pointer: fine)'])
  })

  test("reads a group's own token file, and names a module outside that group that uses one of its tokens", () => {
    const site = siteWith({
      ...clean,
      // A raw value in a token file is where it belongs.
      'src/styles/tokens/install.css': ':root { --gap-steps: 40px; }',
      'src/install/Install.astro': '<style>.i { margin-top: var(--gap-steps); }</style>',
      // The first viewport's inline CSS, and another section's stylesheet, cannot see the install stylesheet's tokens.
      'src/page/Hero.astro': '<style>.h { margin-top: var(--gap-steps); }</style>',
      'src/styles/tokens.css': ':root { --gold: #ffc83d; --gap-hero: var(--gap-steps); }',
      'src/footer/Footer.astro': '<style>.f { margin-top: var(--gap-steps); }</style>'
    })
    const where = 'is declared only in src/styles/tokens/install.css, which only the install stylesheet carries; move it to tokens.css'
    expect(checkSite({ site, repo })).toEqual([
      `src/footer/Footer.astro: --gap-steps ${where}`,
      `src/page/Hero.astro: --gap-steps ${where}`,
      `src/styles/tokens.css: --gap-steps ${where}`
    ])
  })

  test('names a token file no below-fold group carries', () => {
    const site = siteWith({ ...clean, 'src/styles/tokens/glossary.css': ':root { --gap-glossary: 40px; }' })
    expect(checkSite({ site, repo })).toEqual(['src/styles/tokens/glossary.css: no below-fold group named glossary carries it (build/css/below-fold.ts)'])
  })

  // A page's component imports its page token file, so the file is inline on that page alone.
  const releasesPage = {
    'src/styles/page-tokens/releases.css': ':root { --type-version: 96px; }',
    'src/release-notes/ReleaseNotes.astro': "---\nimport '../styles/page-tokens/releases.css'\n---\n<style>.r { font-size: var(--type-version); }</style>"
  }

  test("reads a page's own token file, and names a module on another page that uses one of its tokens", () => {
    const site = siteWith({
      ...clean,
      ...releasesPage,
      // The landing page's inline CSS, and tokens.css on every page, cannot see the release notes page's tokens.
      'src/page/Hero.astro': '<style>.h { font-size: var(--type-version); }</style>',
      'src/styles/tokens.css': ':root { --gold: #ffc83d; --type-hero: var(--type-version); }'
    })
    const where = 'is declared only in src/styles/page-tokens/releases.css, which only the releases page carries; move it to tokens.css'
    expect(checkSite({ site, repo })).toEqual([`src/page/Hero.astro: --type-version ${where}`, `src/styles/tokens.css: --type-version ${where}`])
  })

  test('names a page token file no component imports', () => {
    const site = siteWith({ ...clean, 'src/styles/page-tokens/releases.css': ':root { --type-version: 96px; }' })
    expect(checkSite({ site, repo })).toEqual([
      'src/styles/page-tokens/releases.css: no component imports it, so no page carries it inline (build/tokens/tokens.ts, PAGE_TOKENS)'
    ])
  })

  test('names a page token file for a page PAGE_TOKENS does not know', () => {
    const site = siteWith({
      ...clean,
      'src/styles/page-tokens/glossary.css': ':root { --gap-glossary: 40px; }',
      'src/glossary/Glossary.astro': "---\nimport '../styles/page-tokens/glossary.css'\n---\n<style>.g { margin-top: var(--gap-glossary); }</style>"
    })
    expect(checkSite({ site, repo })).toEqual(['src/styles/page-tokens/glossary.css: no page named glossary in PAGE_TOKENS (build/tokens/tokens.ts)'])
  })

  test('names a raw design value in a stylesheet or an .astro style, and leaves tokens.css and markup alone', () => {
    const site = siteWith({
      ...clean,
      'src/styles/tokens.css': ':root { --gold: #ffc83d; --space-2: 8px; }',
      'src/page/d.css': '.d { margin-top: 12px; color: var(--gold); }',
      'src/page/E.astro': '<p style="x">12px</p><style>.e { padding: var(--space-2); font-weight: 600; }</style>'
    })
    expect(checkSite({ site, repo })).toEqual([
      'src/page/E.astro: raw 600 in "font-weight: 600"; take it from tokens.css',
      'src/page/d.css: raw 12px in "margin-top: 12px"; take it from tokens.css'
    ])
  })

  test('names a stylesheet whose media width is not a --bp token', () => {
    const site = siteWith({
      ...clean,
      'src/styles/tokens.css': ':root { --gold: #ffc83d; --bp-phone: 767px; }',
      'src/page/c.astro': '<style>@media (max-width: 768px) { .c { color: var(--gold); } }</style>'
    })
    expect(checkSite({ site, repo })).toEqual(['src/page/c.astro: breakpoint 768px is not a --bp-* token in tokens.css'])
  })
})

/** Random text from a 64-letter alphabet: it barely gzips, so its gzipped size is easy to aim at. */
const noise = (length: number) => randomBytes(length).toString('base64').slice(0, length).replace(/[+/=]/g, 'x')

/** A page of `pad` noise whose level-9 gzipped size falls within 512 bytes under `target`. */
function pageGzipped(target: number, pad: (text: string) => string): string {
  let length = target
  for (;;) {
    const html = pad(noise(length))
    const bytes = Bun.gzipSync(html, { level: 9 }).length
    if (bytes <= target && bytes > target - 512) return html
    length += Math.round((target - 256 - bytes) * 1.2)
  }
}
const page = (head: string, body: string) => `<html><head>${head}</head><body><h1>ghostframe</h1>${body}</body></html>`

describe('checkSite, first paint', () => {
  test('names a stylesheet linked in <head>, in any attribute order or quoting: first paint would wait for it', () => {
    const site = siteWith({
      ...clean,
      'dist/index.html': page(`<link rel="stylesheet" href="/_astro/a.css"><link href='/_astro/b.css' rel=stylesheet>`, '')
    })
    expect(checkSite({ site, repo })).toEqual([
      'dist/index.html: links the stylesheet /_astro/a.css in <head>; first paint would wait for it, so below-fold styles link in <body> (build/css/below-fold.ts)',
      'dist/index.html: links the stylesheet /_astro/b.css in <head>; first paint would wait for it, so below-fold styles link in <body> (build/css/below-fold.ts)'
    ])
  })

  const demoCss = { 'dist/_astro/demo.x.css': '.demo[data-astro-cid-abc123]{color:var(--gold)}h2[data-astro-cid-def456]{margin:0}' }

  test('takes a stylesheet linked in <body>, before its section, with no finding', () => {
    const body =
      '<link rel="stylesheet" href="/_astro/demo.x.css"><section id="demo"><div class="demo" data-astro-cid-abc123><h2 data-astro-cid-def456>x</h2></div></section>'
    const site = siteWith({ ...clean, ...demoCss, 'dist/index.html': page('', body) })
    expect(checkSite({ site, repo })).toEqual([])
  })

  test('names a body stylesheet linked after the first element it styles: Chrome would paint that element unstyled', () => {
    const body =
      '<section id="demo"><div class="demo" data-astro-cid-abc123><h2 data-astro-cid-def456>x</h2></div></section><link rel=stylesheet href="/_astro/demo.x.css">'
    const site = siteWith({ ...clean, ...demoCss, 'dist/index.html': page('', body) })
    expect(checkSite({ site, repo })).toEqual([
      'dist/index.html: links the stylesheet /_astro/demo.x.css after <div class="demo" data-astro-cid-abc123>, which it styles; Chrome would paint that unstyled, so a below-fold link goes before its section (build/css/below-fold.ts)'
    ])
  })

  test('names a self-closing element that a stylesheet linked after it styles', () => {
    const body = '<section id="demo"><img class="demo" data-astro-cid-abc123/></section><link rel=stylesheet href="/_astro/demo.x.css">'
    const site = siteWith({ ...clean, ...demoCss, 'dist/index.html': page('', body) })
    expect(checkSite({ site, repo })).toEqual([
      'dist/index.html: links the stylesheet /_astro/demo.x.css after <img class="demo" data-astro-cid-abc123/>, which it styles; Chrome would paint that unstyled, so a below-fold link goes before its section (build/css/below-fold.ts)'
    ])
  })

  test('names a body stylesheet the build did not write, rather than pass a link it cannot order', () => {
    const site = siteWith({ ...clean, 'dist/index.html': page('', '<link rel="stylesheet" href="/_astro/gone.x.css"><section id="demo"></section>') })
    expect(checkSite({ site, repo })).toEqual(['dist/index.html: links the stylesheet /_astro/gone.x.css, which dist/ lacks'])
  })

  test('takes a page just under the 40 KB gzipped budget, and names one over it', () => {
    const under = pageGzipped(40 * 1024, text => page('', `<!-- ${text} -->`))
    expect(checkSite({ site: siteWith({ ...clean, 'dist/index.html': under }), repo })).toEqual([])
    const over = pageGzipped(41 * 1024, text => page('', `<!-- ${text} -->`))
    const [finding, ...rest] = checkSite({ site: siteWith({ ...clean, 'dist/index.html': over }), repo })
    expect(rest).toEqual([])
    expect(finding).toMatch(/^dist\/index\.html: the page is \d+ bytes gzipped, over its 40960-byte budget \(two round trips\)$/)
  })

  test('takes inline styles just under their 14 KB gzipped budget, and names them over it', () => {
    const under = pageGzipped(14 * 1024, text => page(`<style>/* ${text} */</style>`, ''))
    expect(checkSite({ site: siteWith({ ...clean, 'dist/index.html': under }), repo })).toEqual([])
    const over = pageGzipped(15 * 1024, text => page(`<style>/* ${text} */</style>`, ''))
    const [finding, ...rest] = checkSite({ site: siteWith({ ...clean, 'dist/index.html': over }), repo })
    expect(rest).toEqual([])
    expect(finding).toMatch(/^dist\/index\.html: its inline styles are \d+ bytes gzipped, over their 14336-byte budget \(first viewport only\)$/)
  })

  test('names a CSP line over its 1,400-character budget', () => {
    const csp = `  Content-Security-Policy: default-src 'self'; style-src 'self' ${"'sha256-x' ".repeat(140)}`
    const site = siteWith({ ...clean, 'dist/_headers': `/*\n${csp}\n` })
    expect(checkSite({ site, repo })).toEqual([
      `dist/_headers: the CSP line is ${csp.length} characters, over its 1400-character budget (one per-page value style, stack.md render path)`
    ])
  })

  test('fails on a build with no _headers rather than pass with no CSP to measure', () => {
    const { ['dist/_headers']: _headers, ...rest } = clean
    expect(checkSite({ site: siteWith(rest), repo })).toEqual(['dist/_headers: missing; build/headers/write.ts writes it'])
  })
})

describe('checkSite, brand files', () => {
  test('finds nothing when every listed brand file ships as exported', () => {
    expect(checkSite({ site: siteWith(clean), repo })).toEqual([])
  })

  test('names a listed brand file that public/brand lacks', () => {
    const { ['public/brand/icons/apple-touch-icon.png']: _left, ...rest } = shipped
    expect(checkSite({ site: siteWith({ ...pages, ...rest }), repo })).toEqual([
      'public/brand/icons/apple-touch-icon.png: missing; build/brand/copy.ts copies every file in BRAND_FILES'
    ])
  })

  test('names a brand file whose bytes differ from docs/design/brand', () => {
    const site = siteWith({ ...clean, ...shipped, 'public/brand/icons/favicon-32.png': 'retouched' })
    expect(checkSite({ site, repo })).toEqual([
      'public/brand/icons/favicon-32.png: differs from docs/design/brand/icons/favicon-32.png; brand files ship as exported (ADR 0018)'
    ])
  })

  test('names a file in public/brand that BRAND_FILES does not list', () => {
    const site = siteWith({ ...clean, ...shipped, 'public/brand/extra.svg': '<svg/>' })
    expect(checkSite({ site, repo })).toEqual(['public/brand/extra.svg: not in BRAND_FILES (build/site-data)'])
  })
})
