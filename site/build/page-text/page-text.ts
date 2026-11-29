// What a reader sees on a built page, which every check of a page's words reads (facts, internal names, font
// coverage). Scripts and styles are not text. The demo (`[data-demo]`) is left out: its scripted session is a story,
// not a statement about ghostframe. The page is read by Bun's HTML parser (HTMLRewriter), never by tag patterns.

/**
 * `html`'s visible text, tags removed, entities decoded, runs of white space collapsed to one space. The demo is left
 * out unless `demo: 'keep'`: checks of what ghostframe states skip it, checks of every word that ships keep it.
 */
export function pageText(html: string, options: { demo: 'skip' | 'keep' } = { demo: 'skip' }): string {
  return decode(read(html, options.demo).text.join('')).replace(/\s+/g, ' ').trim()
}

/** The text of each `<code>` element outside the demo, decoded and trimmed, in page order. */
export function pageCode(html: string): string[] {
  return read(html, 'skip').code.map(c => decode(c).trim())
}

/** One parse of `html`: its text chunks (a space at every tag, as a reader sees a boundary) and each code element's text. */
function read(html: string, demo: 'skip' | 'keep'): { text: string[]; code: string[] } {
  const text: string[] = []
  const code: string[] = []
  let hidden = 0 // inside <script> or <style>
  let inDemo = 0
  let inCode = 0
  /** Counts the element's depth until its end tag; a void element has no content to count. */
  const within = (el: HTMLRewriterTypes.Element, add: (n: number) => void) => {
    if (!el.canHaveContent) return
    add(1)
    el.onEndTag(() => add(-1))
  }
  new HTMLRewriter()
    .on('*', {
      element(el) {
        text.push(' ')
        if (el.canHaveContent) el.onEndTag(() => void text.push(' '))
      }
    })
    .on('script, style', { element: el => within(el, n => (hidden += n)) })
    .on('[data-demo]', { element: el => within(el, n => (inDemo += n)) })
    .on('code', {
      element(el) {
        if (inDemo === 0) code.push('')
        within(el, n => (inCode += n))
      }
    })
    .onDocument({
      text(chunk) {
        if (hidden > 0) return
        if (demo === 'keep' || inDemo === 0) text.push(chunk.text)
        if (inCode > 0 && inDemo === 0) code[code.length - 1] += chunk.text
      }
    })
    .transform(html)
  return { text, code }
}

function decode(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
}
