import { describe, expect, test } from 'bun:test'
import { BELOW_FOLD, groupOf, placeBelowFold } from './below-fold'

const link = (name: string) => `<link rel="stylesheet" href="/_astro/${name}.Ab1-_x.css">`
const page = (head: string) =>
  `<html><head><style>.a{}</style>${head}</head><body><main><section id="top"></section><section id="anatomy"></section>` +
  '<section id="demo" data-demo></section><section id="cockpit"></section><section id="status-line"></section></main>' +
  '<footer class="footer" data-footer></footer></body></html>'

describe('groupOf', () => {
  test('names the group of a built below-fold stylesheet by its file name', () => {
    expect(groupOf('/_astro/demo.C20GaCRl.css')?.name).toBe('demo')
    expect(groupOf('_astro/footer.C2bjYR9B.css')?.name).toBe('footer')
  })

  test('leaves out every other stylesheet, a page chunk named like a group included', () => {
    expect(groupOf('/_astro/index.Dc_LJQAM.css')).toBeUndefined()
    expect(groupOf('/_astro/demo-extra.C20GaCRl.css')).toBeUndefined()
    expect(groupOf('/_astro/demo.C20GaCRl.js')).toBeUndefined()
  })
})

/** The below-fold group a source module's styles go to. */
const of = (id: string) => BELOW_FOLD.find(g => g.modules.test(id))?.name

describe('BELOW_FOLD', () => {
  test('takes each section piece by its module path, and leaves the first-viewport pieces inline', () => {
    expect(of('D:/x/site/src/anatomy/Anatomy.astro?astro&type=style&index=0&lang.css')).toBe('anatomy')
    expect(of('/x/site/src/page/callout.css')).toBe('anatomy')
    expect(of('/x/site/src/demo/Terminal.astro?astro&type=style&index=0&lang.css')).toBe('demo')
    expect(of('/x/site/src/features/Features.astro?astro&type=style&index=0&lang.css')).toBe('cockpit')
    expect(of('/x/site/src/status-line/StatusSection.astro?astro&type=style&index=0&lang.css')).toBe('status')
    expect(of('/x/site/src/install/Install.astro?astro&type=style&index=0&lang.css')).toBe('install')
    expect(of('/x/site/src/page/Tooltip.astro?astro&type=style&index=0&lang.css')).toBe('install')
    expect(of('/x/site/src/compatibility/Compatibility.astro?astro&type=style&index=0&lang.css')).toBe('compatibility')
    expect(of('/x/site/src/how-it-works/Checked.astro?astro&type=style&index=0&lang.css')).toBe('how-it-works')
    expect(of('/x/site/src/privacy/Privacy.astro?astro&type=style&index=0&lang.css')).toBe('privacy')
    expect(of('/x/site/src/faq/Faq.astro?astro&type=style&index=0&lang.css')).toBe('faq')
    for (const piece of ['Release', 'ReleaseRail', 'ChangeRow', 'Highlight']) {
      expect(of(`/x/site/src/release-notes/${piece}.astro?astro&type=style&index=0&lang.css`)).toBe('release')
    }
    // Each group's own token file rides in its stylesheet; tokens.css stays inline.
    for (const name of BELOW_FOLD.map(g => g.name)) expect(of(`D:\\x\\site\\src\\styles\\tokens\\${name}.css`)).toBe(name)
    expect(of('/x/site/src/styles/tokens.css')).toBeUndefined()
    expect(of('/x/site/src/motion/MotionSwitch.astro?astro&type=style&index=0&lang.css')).toBe('footer')
    const inline = [
      'frame/Hero.astro',
      // The boot curtain covers the hero's art from the first paint.
      'motion/BootCurtain.astro',
      'nav/Nav.astro',
      'status-line/StatusRail.astro',
      'status-line/Meter.astro',
      'page/TitleBlock.astro',
      'install/CommandBlock.astro',
      'release-notes/ReleaseNotes.astro',
      'release-notes/ReleaseHeader.astro',
      'release-notes/FilterBar.astro'
    ]
    for (const first of inline) {
      expect(of(`/x/site/src/${first}?astro&type=style&index=0&lang.css`)).toBeUndefined()
    }
  })
})

describe('placeBelowFold', () => {
  test('moves each below-fold link from the head to just before its section, and leaves the rest', () => {
    const html = placeBelowFold(page(link('anatomy') + link('footer') + '<link rel="icon" href="/x.png">'))
    expect(html).toBe(
      page('<link rel="icon" href="/x.png">')
        .replace('<section id="anatomy">', `${link('anatomy')}<section id="anatomy">`)
        .replace('<footer class="footer"', `${link('footer')}<footer class="footer"`)
    )
  })

  test("puts the release entry's link just before the entries, and none in the head", () => {
    const releases =
      `<html><head><style>.a{}</style>${link('release')}</head><body><main><section class="release-head"></section>` +
      '<div class="release-entry" data-astro-cid-x><article id="v1.0.0"></article></div></main></body></html>'
    const html = placeBelowFold(releases)
    expect(html.slice(0, html.indexOf('</head>'))).not.toContain('<link')
    expect(html).toContain(`${link('release')}<div class="release-entry"`)
  })

  test('leaves a page with no below-fold link as it is', () => {
    expect(placeBelowFold(page(''))).toBe(page(''))
  })

  test("fails on a below-fold link whose page lacks the link's section", () => {
    expect(() => placeBelowFold(`<head>${link('demo')}</head><body></body>`)).toThrow('demo.Ab1-_x.css goes before <section id="demo"')
  })

  test('fails on a stylesheet link outside the head, rather than guess where it belongs', () => {
    expect(() => placeBelowFold(page('').replace('<main>', `<main>${link('demo')}`))).toThrow('a stylesheet link outside <head>')
  })

  test('fails on a page with no </head>, as mergeValueStyles does', () => {
    expect(() => placeBelowFold(`<head>${link('demo')}<body><section id="demo"></section></body>`)).toThrow('a page has no </head>')
  })
})
