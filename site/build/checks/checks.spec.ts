import { describe, expect, test } from 'bun:test'
import { randomBytes } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { BRAND_FILES } from '../site-data/site-data'
import { checkSite } from './checks'

const repo = join(import.meta.dir, '..', 'site-data', 'fixtures', 'repo')

/** A throwaway site/ folder: `files` maps a path inside it to its content. */
function siteWith(files: Record<string, string | Buffer>): string {
  const root = mkdtempSync(join(tmpdir(), 'site-'))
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
  'src/styles/tokens.css': ':root { --gold: #ffc83d; }',
  'src/page/a.css': '.a { color: var(--gold); }'
}
const clean = { ...pages, ...shipped }

describe('checkSite', () => {
  test('finds nothing on a clean site', () => {
    expect(checkSite({ site: siteWith(clean), repo })).toEqual([])
  })

  test('fails on a site with no dist/ rather than passing with nothing to check', () => {
    const { ['dist/index.html']: _page, ...rest } = clean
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

describe('checkSite, first paint', () => {
  test('names a page that links a stylesheet: its styles ship inline', () => {
    const site = siteWith({ ...clean, 'dist/index.html': '<link rel="stylesheet" href="/_astro/a.css"><h1>ghostframe</h1>' })
    expect(checkSite({ site, repo })).toEqual([
      'dist/index.html: links the stylesheet /_astro/a.css; first paint would wait for it, so styles ship inline (build.inlineStylesheets)'
    ])
  })

  test('names a page whose gzipped bytes pass the two-round-trip budget', () => {
    // Hex text gzips to about half its length: 96 KB of it is about 48 KB gzipped, over the 40 KB budget.
    const big = `<h1>ghostframe</h1><!-- ${randomBytes(48 * 1024).toString('hex')} -->`
    const [finding, ...rest] = checkSite({ site: siteWith({ ...clean, 'dist/index.html': big }), repo })
    expect(rest).toEqual([])
    expect(finding).toMatch(/^dist\/index\.html: \d+ bytes gzipped, over the 40960-byte budget/)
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
