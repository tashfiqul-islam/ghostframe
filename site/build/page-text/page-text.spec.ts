import { describe, expect, test } from 'bun:test'
import { pageCode, pageMarked, pageText } from './page-text'

describe('pageText', () => {
  test('is what a reader sees: tags gone, entities decoded', () => {
    expect(pageText('<h1>ghost<b>frame</b></h1><p>a &amp; b &lt;c&gt;</p>')).toBe('ghost frame a & b <c>')
  })

  test('leaves out inline scripts and styles', () => {
    expect(pageText('<style>.a[data-astro-cid-v434]{}</style><script>const v2 = 1</script><p>text</p>')).toBe('text')
  })

  test('leaves out the demo, whose scripted session is a story, not a statement', () => {
    expect(pageText('<section data-demo><pre>Bun 1.4.1</pre></section><p>v1.0.0</p>')).toBe('v1.0.0')
  })

  test("leaves out the boot curtain: its log and hex dump are the board's story, not a statement", () => {
    expect(pageText('<div data-boot-curtain aria-hidden="true"><div>T+0120 ghostframe --attach</div><div>0000 67 68</div></div><p>v1.0.0</p>')).toBe('v1.0.0')
  })

  test('keeps a section that is not the demo', () => {
    expect(pageText('<section id="install"><p>v1.0.0</p></section>')).toBe('v1.0.0')
  })

  test('leaves out the whole demo, a nested section inside it included', () => {
    expect(pageText('<section data-demo><section><p>a</p></section><pre>Bun 1.4.1</pre></section><p>v1.0.0</p>')).toBe('v1.0.0')
  })
})

describe('pageText, marked elements', () => {
  const html = '<p>a <span data-fact="x">b <i>c</i></span> d</p>'

  test('keeps them by default and leaves them out on request', () => {
    expect([pageText(html), pageText(html, { demo: 'skip', marked: 'skip' })]).toEqual(['a b c d', 'a d'])
  })
})

describe('quoted history', () => {
  test('is never prose: pageText leaves it out, the demo kept or not', () => {
    const html = '<p>a</p><ul data-quoted><li>b <i>c</i></li></ul><p>d</p>'
    expect([pageText(html), pageText(html, { demo: 'keep' })]).toEqual(['a d', 'a d'])
  })

  test('holds no code a check reads', () => {
    expect(pageCode('<ul data-quoted><li><code>/plugin old</code></li></ul><code>x</code>')).toEqual(['x'])
  })

  test('still holds facts: a data-fact element inside it is read', () => {
    expect(pageMarked('<ul data-quoted><li><span data-fact="x">a</span></li></ul>', 'x')).toEqual(['a'])
  })
})

describe('pageMarked', () => {
  test('lists the text of each element marked data-fact="name", collapsed, outside the demo', () => {
    const html =
      '<span data-fact="x"> a\n  <b>b</b> </span><span data-fact="y">no</span><section data-demo><i data-fact="x">demo</i></section><i data-fact="x">c</i>'
    expect(pageMarked(html, 'x')).toEqual(['a b', 'c'])
  })
})

describe('pageCode', () => {
  test('lists each <code> text outside the demo, decoded and trimmed', () => {
    const html = '<p>Run <code> /plugin install ghostframe@ghostframe </code></p><section data-demo><code>bun test</code></section><code>a &amp; b</code>'
    expect(pageCode(html)).toEqual(['/plugin install ghostframe@ghostframe', 'a & b'])
  })

  test('leaves no tag behind when tags are split to rebuild one (<scr<b>ipt>)', () => {
    const code = pageCode('<code><scr<b>ipt>alert(1)</scr</b>ipt></code>')
    expect(code).toHaveLength(1)
    expect(code[0]).not.toContain('<script')
  })

  test('leaves no tag behind when one is cut off before its >', () => {
    expect(pageCode('<code>a <script</code>')[0]).not.toContain('<script')
  })

  test('skips a <code> inside a demo whose nested section would end a pattern early', () => {
    expect(pageCode('<section data-demo><section></section><code>bun test</code></section><code>x</code>')).toEqual(['x'])
  })
})

describe('pageText with the demo kept', () => {
  test('includes the demo for checks of every word that ships', () => {
    expect(pageText('<section data-demo><pre>Bun 1.4.1</pre></section><p>v1.0.0</p>', { demo: 'keep' })).toBe('Bun 1.4.1 v1.0.0')
  })
})
