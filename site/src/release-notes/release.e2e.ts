import { expect, test, type Locator, type Page } from '@playwright/test'
import { type ReleaseEntry, formatDay, groupKey } from '#build/release-notes/releases'
import { siteData } from '#build/site-data/site-data'
import { words } from '../content/words'

const { releases, facts, start } = siteData()
const newest = releases[0]!
const oldest = releases.at(-1)!
// The install block's commands: the README's, up to and including the status line's (as the install section shows).
const install = facts.commands.slice(0, facts.commands.indexOf(facts.statusLineCommand) + 1)
// Releases-1440's scope colours (HANDOFF 16): hooks teal, cockpit gold, statusline amber, the rest grey.
const SCOPE: Record<string, string> = { hooks: 'rgb(126, 200, 190)', cockpit: 'rgb(255, 200, 61)', statusline: 'rgb(250, 179, 135)' }
const GREY = 'rgb(140, 136, 153)'

const entry = (page: Page, r: ReleaseEntry) => page.locator(`article[id="v${r.version}"]`)

/** The parts a release's rail links, in HANDOFF 16's order: only those it has. */
function parts(r: ReleaseEntry, i: number): string[] {
  const doc = r.doc
  return [
    ...(doc && doc.highlights.length > 0 ? ['highlights'] : []),
    ...(doc && doc.also.length > 0 ? ['also'] : []),
    ...r.groups.map(g => groupKey(g.name)),
    ...(doc && doc.requirements.length > 0 ? ['requirements'] : []),
    ...(doc && doc.limits.length > 0 ? ['limits'] : []),
    ...(i === 0 ? ['install'] : [])
  ]
}

const isGroup = (r: ReleaseEntry, part: string) => r.groups.some(g => groupKey(g.name) === part)

/** Whether each of `locator`'s elements sits inside quoted history. */
const quoted = (locator: Locator) => locator.evaluateAll(els => els.map(el => el.closest('[data-quoted]') !== null))

// The entries' wrapper clips with a 24 px margin on every side (ReleaseNotes.astro) so the rail's version frame, 16 px
// out with its 2 px corners, stays whole. Nothing else may lean on that margin: every box in the entries sits inside
// the wrapper's, unless a clipping box of its own (a crop, a scroller) holds it.
for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 }
]) {
  test.describe(`the release entries at ${String(viewport.width)}`, () => {
    test.use({ viewport })

    test('paint nothing past their wrapper but the version frame, which stays inside its 24 px margin', async ({ page }) => {
      await page.goto('/releases/')
      const found = await page.locator('.release-entry').evaluate(wrapper => {
        const box = wrapper.getBoundingClientRect()
        const past = (r: DOMRect) => Math.max(box.left - r.left, box.top - r.top, r.right - box.right, r.bottom - box.bottom)
        // Under a box that clips (overflow other than visible), an element is that box's to hold.
        const held = (el: Element) => {
          for (let up = el.parentElement; up && up !== wrapper; up = up.parentElement) {
            const style = getComputedStyle(up)
            if (style.overflowX !== 'visible' || style.overflowY !== 'visible') return true
          }
          return false
        }
        const frames = [...wrapper.querySelectorAll('[data-release-rail] .tag')]
        const outside = [...wrapper.querySelectorAll('*')]
          // checkVisibility: a closed <details>'s content keeps a box but is never painted.
          .filter(el => !frames.includes(el) && el.checkVisibility() && !held(el))
          .map(el => ({ el, r: el.getBoundingClientRect() }))
          .filter(({ r }) => r.width > 0 && r.height > 0 && past(r) > 0.5)
          .map(({ el, r }) => `${el.tagName.toLowerCase()}.${el.className} ${past(r).toFixed(1)} px`)
        return { outside, frames: frames.map(el => past(el.getBoundingClientRect())) }
      })
      expect(found.outside).toEqual([])
      // The frame and its corners (2 px, --corner-weight) inside the 24 px margin.
      for (const out of found.frames) expect(out + 2).toBeLessThanOrEqual(24)
    })
  })
}

test.describe('the release entry at 1440', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('sets each release as an article: a 232 px sticky rail at 96 px beside up to 976 px', async ({ page }) => {
    await page.goto('/releases/')
    const articles = page.locator('article[id^="v"]')
    await expect(articles).toHaveCount(releases.length)
    const shapes = await articles.evaluateAll(els =>
      els.map(el => {
        const rail = el.querySelector('[data-release-rail]')!
        const style = getComputedStyle(rail)
        return {
          id: el.id,
          rail: [style.position, style.top, rail.getBoundingClientRect().width],
          body: el.querySelector('[data-release-body]')!.getBoundingClientRect().width,
          title: el.querySelector('h2')?.textContent
        }
      })
    )
    expect(shapes.map(s => [s.id, s.rail, s.title])).toEqual(
      releases.map(r => [`v${r.version}`, ['sticky', '96px', 232], `${words.releaseNotes.entry.title} ${r.version}`])
    )
    for (const s of shapes) expect(s.body).toBeLessThanOrEqual(976)
  })

  test('the rail sticks 96 px from the top while its article scrolls past', async ({ page }) => {
    await page.goto('/releases/')
    // A group halfway down the newest entry: the article's top has scrolled away, its end is still below.
    const groups = entry(page, newest).locator('[data-group]')
    await groups.nth(Math.floor(newest.groups.length / 2)).scrollIntoViewIfNeeded()
    const rail = entry(page, newest).locator('[data-release-rail]')
    expect(await entry(page, newest).evaluate(el => el.getBoundingClientRect().top)).toBeLessThan(0)
    await expect.poll(() => rail.evaluate(el => el.getBoundingClientRect().top)).toBe(96)
  })

  test('the title is 48 px, tracked as the boards draw it', async ({ page }) => {
    await page.goto('/releases/')
    const title = entry(page, newest).getByRole('heading', { level: 2 })
    await expect(title).toHaveCSS('font-size', '48px')
    await expect(title).toHaveCSS('line-height', '48px')
  })

  test('the rail links one 36 px row per part present, in the entry order, to that part', async ({ page }) => {
    await page.goto('/releases/')
    const rails = await page.locator('[data-release-rail]').evaluateAll(els =>
      els.map(rail =>
        [...rail.querySelectorAll('a[data-part]')].map(a => ({
          part: a.getAttribute('data-part'),
          href: a.getAttribute('href'),
          height: a.getBoundingClientRect().height,
          // The part it links: its id, and the group it shows, if any.
          target: document.getElementById(a.getAttribute('href')!.slice(1))?.getAttribute('data-group') ?? 'found'
        }))
      )
    )
    expect(rails).toEqual(
      releases.map((r, i) => parts(r, i).map(part => ({ part, href: `#v${r.version}-${part}`, height: 36, target: isGroup(r, part) ? part : 'found' })))
    )
  })

  test('a change row is four columns: the scope in its colour, the sentence, the pull request and the commit', async ({ page }) => {
    await page.goto('/releases/')
    const changes = newest.groups.flatMap(g => g.changes)
    const rows = entry(page, newest).locator('[data-change]')
    await expect(rows.first()).toHaveCSS('grid-template-columns', /^104px \d+(\.\d+)?px 48px 72px$/)
    // A row with no scope draws none (release-please writes a commit with no scope so).
    const colours = await rows.locator('[data-scope]').evaluateAll(els => els.map(el => getComputedStyle(el).color))
    expect(colours).toEqual(changes.flatMap(c => (c.scope === null ? [] : [SCOPE[c.scope] ?? GREY])))
    // Every sentence starts in the same column, scope or none.
    const starts = await rows.locator('[data-text]').evaluateAll(els => els.map(el => Math.round(el.getBoundingClientRect().left)))
    expect(new Set(starts).size).toBe(1)
    const withPr = changes.findIndex(c => c.pullRequest !== null && c.scope !== null)
    const row = rows.nth(withPr)
    await expect(row.locator('[data-scope]')).toHaveText(changes[withPr]!.scope!)
    await expect(row.locator('[data-pr]')).toHaveText(`#${changes[withPr]!.pullRequest}`)
    await expect(row.locator('[data-pr]')).toHaveAttribute('href', `${facts.repository}/pull/${changes[withPr]!.pullRequest}`)
    await expect(row.locator('[data-commit]')).toHaveAttribute('href', `${facts.repository}/commit/${changes[withPr]!.commit}`)
    const without = changes.findIndex(c => c.pullRequest === null)
    if (without >= 0) await expect(rows.nth(without).locator('a[data-pr]')).toHaveCount(0)
  })

  test('Internal is a closed details', async ({ page }) => {
    test.skip(!newest.groups.some(g => g.name === 'Internal'), 'the newest release has no Internal group')
    await page.goto('/releases/')
    const internal = entry(page, newest).locator('[data-group="internal"] details')
    await expect(internal).toHaveCount(1)
    await expect(internal).not.toHaveAttribute('open')
    await expect(internal.locator('[data-change]').first()).toBeHidden()
  })

  test('the highlights are a 2 x 2 grid: crops 1 to 3 in the demo, then the tiles', async ({ page }) => {
    await page.goto('/releases/')
    const shown = newest.doc?.highlights.length ?? 0
    test.skip(shown === 0, 'the newest release has no highlights')
    const grid = entry(page, newest).locator('[data-highlights]')
    await expect(grid).toHaveCSS('grid-template-columns', /^\d+(\.\d+)?px \d+(\.\d+)?px$/)
    const items = grid.locator('[data-highlight]')
    await expect(items).toHaveCount(shown)
    // Each highlight's visual: a crop's <pre> for the first three, three tiles for the fourth, none after.
    const visuals = await items.evaluateAll(els =>
      els.map(el => [el.querySelectorAll('[data-demo] pre').length, el.querySelectorAll('[data-demo] [data-tile]').length])
    )
    expect(visuals).toEqual(Array.from({ length: shown }, (_, k) => (k < 3 ? [1, 0] : k === 3 ? [0, 3] : [0, 0])))
  })

  test("the install block shows the commands on the newest release only; the start of history on the oldest's", async ({ page }) => {
    await page.goto('/releases/')
    await expect(page.locator(`[id="v${newest.version}-install"]`).locator('[data-command]')).toHaveText(install)
    await expect(page.locator('[data-release-install]')).toHaveCount(1)
    const startLine = page.locator('[data-release-start]')
    await expect(startLine).toHaveCount(1)
    await expect(entry(page, oldest).locator('[data-release-start]')).toContainText(`${formatDay(start.date)} · ${start.commit}`)
  })

  test("quoted history holds the release's words; the version, state, counts and commands stand outside it", async ({ page }) => {
    await page.goto('/releases/')
    const article = entry(page, newest)
    const inside = '[data-change], [data-summary], [data-highlight-text], [data-also], [data-requirement], [data-limit]'
    const outside = 'h2, [data-state], [data-state-date], [data-count], [data-compare], [data-command]'
    const [quotedInside, quotedOutside] = await Promise.all([quoted(article.locator(inside)), quoted(article.locator(outside))])
    expect(quotedInside.length).toBeGreaterThan(0)
    expect(quotedInside.every(Boolean)).toBe(true)
    expect(quotedOutside.length).toBeGreaterThan(0)
    expect(quotedOutside.some(Boolean)).toBe(false)
  })
})

test("the built page links the entry's stylesheet just before the entries, and none in its head", async ({ request }) => {
  const html = await (await request.get('/releases/')).text()
  expect(html.slice(0, html.indexOf('</head>'))).not.toMatch(/<link\b[^>]*stylesheet/)
  expect(html).toMatch(/<link\b[^>]*href="?\/_astro\/release\.[\w-]+\.css"?[^>]*><div class="release-entry"/)
})

test.describe('the release entry at 390', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('is one column, and the title is 34 px / 1.02', async ({ page }) => {
    await page.goto('/releases/')
    const rail = (await entry(page, newest).locator('[data-release-rail]').boundingBox())!
    const body = (await entry(page, newest).locator('[data-release-body]').boundingBox())!
    expect(body.y).toBeGreaterThan(rail.y + rail.height - 1)
    expect(body.width).toBe(350)
    const title = entry(page, newest).getByRole('heading', { level: 2 })
    await expect(title).toHaveCSS('font-size', '34px')
    await expect(title).toHaveCSS('line-height', '34.68px')
  })

  test('a change row stacks: the scope and numbers on one line, the sentence under them', async ({ page }) => {
    await page.goto('/releases/')
    const row = entry(page, newest).locator('[data-change]:has([data-scope])').first()
    const scope = (await row.locator('[data-scope]').boundingBox())!
    const commit = (await row.locator('[data-commit]').boundingBox())!
    const text = (await row.locator('[data-text]').boundingBox())!
    expect(Math.abs(scope.y + scope.height - (commit.y + commit.height))).toBeLessThan(2)
    expect(text.y).toBeGreaterThanOrEqual(scope.y + scope.height)
    // Every row, with a scope or none: the sentence under its numbers, in one column.
    const rows = await entry(page, newest)
      .locator('[data-change]')
      .evaluateAll(els =>
        els.map(el => {
          const t = el.querySelector('[data-text]')!.getBoundingClientRect()
          const c = el.querySelector('[data-commit]')!.getBoundingClientRect()
          return { left: Math.round(t.left), below: t.top >= c.bottom - 0.5 }
        })
      )
    expect(new Set(rows.map(r => r.left)).size).toBe(1)
    expect(rows.every(r => r.below)).toBe(true)
  })

  test('a highlight visual clips under a fade', async ({ page }) => {
    await page.goto('/releases/')
    test.skip(!newest.doc?.highlights.length, 'the newest release has no highlights')
    const visual = entry(page, newest).locator('[data-highlight] [data-demo]').first()
    expect(await visual.evaluate(el => getComputedStyle(el).maskImage)).toContain('linear-gradient')
  })
})
