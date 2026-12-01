import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { inlineHtml, readReleaseDoc } from './release-doc'

// A copy of docs/development/releases/1.0.0.md, the human summary above the 1.0.0 release's generated notes.
const markdown = readFileSync(join(import.meta.dir, 'fixtures/1.0.0.md'), 'utf8')
const file = 'docs/development/releases/1.0.0.md'
const doc = readReleaseDoc(markdown, '1.0.0', file)

describe('readReleaseDoc', () => {
  test('reads the four highlights, each title without its period and each text starting upper case', () => {
    expect(doc.highlights).toEqual([
      {
        title: 'The conversation on the left, the work on the right',
        text: 'Each turn opens with a header and your message and ends with a receipt: how long it took, what it did, whether it passed.'
      },
      { title: 'A live timeline', text: 'While Claude works, the pane shows every step on a time track, failures and fixes included.' },
      { title: 'Every file the turn changed', text: 'With its counts and its diff one key away.' },
      {
        title: 'The status line',
        text: 'Installed with one command: model and effort, repository and branch, changes or the PR that needs you, context, and the 5-hour and weekly budgets with their pace and reset times.'
      }
    ])
  })

  test('reads the four "Also in" rows, the last one with its two items', () => {
    expect(doc.also.map(a => a.title)).toEqual([
      'Cockpit is on by default',
      'It stays out of the way on untested Claude Code versions',
      'Install from the marketplace',
      'Security fixes in the status line'
    ])
    expect(doc.also[0]!.text).toBe(
      'It starts as soon as the plugin loads. To turn it off, set **Cockpit pane** to off in `/config`, or start a session with `GHOSTFRAME_COCKPIT=0` ([configuration](https://github.com/tashfiqul-islam/ghostframe/blob/v1.0.0/docs/guide/configuration.md)).'
    )
    // Only a text that ran on after a comma gains a capital: the product name stays lower case.
    expect(doc.also[1]!.text).toStartWith('ghostframe declares the Claude Code versions it is tested with')
    expect(doc.also[3]!.text).toBe('')
    expect(doc.also.map(a => a.items.length)).toEqual([0, 0, 0, 2])
    expect(doc.also[3]!.items[0]).toStartWith(
      'Text from outside, such as a folder or branch name, could carry escape sequences into your terminal: colours, a fake link'
    )
  })

  test('reads 3 requirements and 4 known limits, each as written', () => {
    expect(doc.requirements).toHaveLength(3)
    expect(doc.requirements[0]).toBe('Claude Code 2.1.329 up to, not including, 2.2.0, in a terminal. Outside that range ghostframe stays dormant.')
    expect(doc.limits).toHaveLength(4)
    expect(doc.limits[1]).toBe('Files outside the project are listed but never diffed.')
  })

  test('reads the summary as its 2 paragraphs, leaving out the blockquote note', () => {
    expect(doc.summary).toHaveLength(2)
    expect(doc.summary[0]).toStartWith('ghostframe is a Claude Code plugin with two parts. **Cockpit** is a redesigned chat UI')
    expect(doc.summary[1]).toBe('This is the first release.')
    expect(doc.summary.join(' ')).not.toContain('gh release edit')
  })

  test('fails, naming the file and the part, when a part is missing', () => {
    const cut = markdown.slice(0, markdown.indexOf('## Known limits'))
    expect(() => readReleaseDoc(cut, '1.0.0', file)).toThrow(`release doc ${file} has no "## Known limits"`)
  })

  test('fails when the doc is for another version', () => {
    expect(() => readReleaseDoc(markdown, '1.1.0', 'docs/development/releases/1.1.0.md')).toThrow(
      'release doc docs/development/releases/1.1.0.md is not headed "# ghostframe 1.1.0"'
    )
  })
})

describe('inlineHtml', () => {
  test('turns bold, code spans and https links into HTML', () => {
    expect(inlineHtml('**a** `b` [c](https://x.y/)')).toBe('<strong>a</strong> <code>b</code> <a href="https://x.y/">c</a>')
  })

  test('escapes everything else, code included', () => {
    expect(inlineHtml('a <b> & `<i>`')).toBe('a &lt;b&gt; &amp; <code>&lt;i&gt;</code>')
  })

  test('fails on a link that is not https', () => {
    expect(() => inlineHtml('[c](http://x.y/)')).toThrow('http://x.y/')
  })
})
