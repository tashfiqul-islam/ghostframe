// What a reader sees on a built page, which every check of a page's words reads (facts, internal names, font
// coverage). Scripts and styles are not text. The demo (`[data-demo]`) is left out: its scripted session is a story,
// not a statement about ghostframe; so is the boot curtain (`[data-boot-curtain]`), whose log and hex dump are the Boot
// board's. Quoted history (`[data-quoted]`, the release notes' changes) is never prose to a
// check: it is what was said then, not what ghostframe states now, so only its `data-fact` elements are read. The page
// is read by Bun's HTML parser (HTMLRewriter), never by tag patterns.

/** The lines around quoted history in a Markdown page (plan ruling 13); the checks read them as `<div data-quoted>`. */
export const QUOTED = '<!-- quoted -->'
export const UNQUOTED = '<!-- /quoted -->'

/**
 * `html`'s visible text, tags removed, entities decoded, runs of white space collapsed to one space, quoted history
 * left out. The demo is left out unless `demo: 'keep'`: checks of what ghostframe states skip it, checks of every word
 * that ships keep it.
 */
export function pageText(html: string, options: { demo: 'skip' | 'keep'; marked?: 'skip' | 'keep' } = { demo: 'skip' }): string {
  return decode(read(html, options.demo, options.marked ?? 'keep').text.join(''))
    .replace(/\s+/g, ' ')
    .trim()
}

/** The text of each element outside the demo marked `data-fact="name"`, decoded, white space collapsed, in page order. */
export function pageMarked(html: string, name: string): string[] {
  return read(html, 'skip', 'keep')
    .marked.filter(m => m.name === name)
    .map(m => decode(m.text).replace(/\s+/g, ' ').trim())
}

/** The text of each `<code>` element outside the demo and quoted history, decoded and trimmed, in page order. */
export function pageCode(html: string): string[] {
  return read(html, 'skip', 'keep').code.map(c => decode(c).trim())
}

/** Counts an element's depth until its end tag; a void element has no content to count. */
function within(el: HTMLRewriterTypes.Element, add: (n: number) => void): void {
  if (!el.canHaveContent) return
  add(1)
  el.onEndTag(() => add(-1))
}

/**
 * One parse of `html`: its text chunks (a space at every tag, as a reader sees a boundary), each code element's text
 * and each `data-fact` element's text. `marked: 'skip'` leaves the marked elements out of `text`. Quoted history adds
 * nothing to `text` or `code`; its marked elements are still found.
 */
function read(html: string, demo: 'skip' | 'keep', marked: 'skip' | 'keep'): { text: string[]; code: string[]; marked: { name: string; text: string }[] } {
  const text: string[] = []
  const code: string[] = []
  const found: { name: string; text: string }[] = []
  let inMarked = 0
  let hidden = 0 // inside <script> or <style>
  let inDemo = 0
  let inQuoted = 0
  let inCode = 0
  new HTMLRewriter()
    .on('*', {
      element(el) {
        text.push(' ')
        if (el.canHaveContent) el.onEndTag(() => void text.push(' '))
      }
    })
    .on('script, style', { element: el => within(el, n => (hidden += n)) })
    .on('[data-demo], [data-boot-curtain]', { element: el => within(el, n => (inDemo += n)) })
    .on('[data-quoted]', { element: el => within(el, n => (inQuoted += n)) })
    .on('[data-fact]', {
      element(el) {
        if (inDemo === 0 && inMarked === 0) found.push({ name: el.getAttribute('data-fact')!, text: '' })
        within(el, n => (inMarked += n))
      }
    })
    .on('code', {
      element(el) {
        if (inDemo === 0 && inQuoted === 0) code.push('')
        within(el, n => (inCode += n))
      }
    })
    .onDocument({
      text(chunk) {
        if (hidden > 0) return
        if ((demo === 'keep' || inDemo === 0) && (marked === 'keep' || inMarked === 0) && inQuoted === 0) text.push(chunk.text)
        if (inMarked > 0 && inDemo === 0) found[found.length - 1]!.text += chunk.text
        if (inCode > 0 && inDemo === 0 && inQuoted === 0) code[code.length - 1] += chunk.text
      }
    })
    .transform(html)
  return { text, code, marked: found }
}

function decode(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
}
