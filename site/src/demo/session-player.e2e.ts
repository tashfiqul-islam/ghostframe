// The demo's player (HANDOFF 7.1; Motion "session plays"): the turn waits at its start until the section is 40% in view,
// then the prompt types and the steps land 40 ms apart, each fading in over 180 ms, while the rail ticks from the hero's
// 41 / 34 / 8 to 47 / 36 / 8 and the counter to step 23 of 23 (plan ruling 18). Pause, Replay and Read as text.
import { expect, test, type Locator, type Page } from '@playwright/test'

import { samples, session } from '../content/session'
import { words } from '../content/words'

const { demo, statusRail } = words
const section = (page: Page) => page.locator('section#demo')
const button = (page: Page, name: string) => section(page).getByRole('button', { name, exact: true })
const steps = session.pane.steps.length

/** The rail's three tile values, as the tiles print them at 1440. */
const rail = (page: Page) => section(page).locator('[data-terminal] [data-tile] b').allInnerTexts()
const meters = (page: Page) =>
  section(page)
    .locator('[data-terminal] [role="meter"]')
    .evaluateAll(list => list.map(m => m.getAttribute('aria-valuenow')))
const counter = (page: Page) => section(page).locator('[data-progress]')
/** A button's surface and edge colours. */
const colours = (el: Locator) => el.evaluate(b => ({ surface: getComputedStyle(b).backgroundColor, edge: getComputedStyle(b).borderTopColor }))

/** Scrolls so that `ratio` of the demo section shows at the viewport's bottom. */
async function showSection(page: Page, ratio: number): Promise<void> {
  await section(page).evaluate((el, r) => {
    const box = el.getBoundingClientRect()
    scrollBy(0, box.top - (innerHeight - box.height * r))
  }, ratio)
}

test.describe('the demo player at 1440', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('the turn starts at 40% in view, steps 40 ms apart with a 180 ms fade, and the rail goes 41/34/8 → 47/36/8', async ({ page }) => {
    await page.goto('/')
    await showSection(page, 0.3)
    // At its start: the hero's reading, step 0, and nothing landed.
    await expect.poll(() => rail(page)).toEqual(samples.rail.tiles.map(t => `${String(t.value)}%`))
    expect(await meters(page)).toEqual(samples.rail.tiles.map(t => String(t.value)))
    await expect(counter(page)).toHaveText(demo.progress.replace('{step}', '0').replace('{steps}', '23'))
    const terminal = section(page).locator('[data-terminal]')
    expect(await terminal.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0)
    await page.waitForTimeout(300)
    expect(await terminal.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0)
    // 40% in view: it plays.
    await showSection(page, 0.45)
    await expect.poll(() => terminal.evaluate(el => el.getAnimations({ subtree: true }).length)).toBeGreaterThan(0)
    // Each timeline step lands 40 ms after the one before it, fading in over 180 ms.
    const timing = await terminal.locator('[data-pane-tab="timeline"] [data-land]').evaluateAll(list => {
      const byBeat = new Map<string, { delay: number; duration: number }>()
      for (const el of list) {
        const style = getComputedStyle(el)
        byBeat.set(el.getAttribute('data-land')!, { delay: parseFloat(style.animationDelay) * 1000, duration: parseFloat(style.animationDuration) * 1000 })
      }
      return [...byBeat.entries()].toSorted((a, b) => Number(a[0]) - Number(b[0])).map(([, t]) => t)
    })
    const landed = timing.slice(0, steps)
    expect(landed).toHaveLength(steps)
    for (const [i, t] of landed.entries()) {
      expect(t.duration).toBeCloseTo(180, 0)
      if (i > 0) expect(t.delay - landed[i - 1]!.delay).toBeCloseTo(40, 0)
    }
    // The prompt types first: the first step lands after it.
    const typing = await terminal.locator('[data-conversation] .card').evaluate(el => parseFloat(getComputedStyle(el).animationDuration) * 1000)
    expect(typing).toBeGreaterThan(0)
    expect(landed[0]!.delay).toBeGreaterThanOrEqual(typing)
    // The turn's end: the session's reading.
    const end = [session.statusLine.context, session.statusLine.fiveHour, session.statusLine.week]
    await expect.poll(() => rail(page), { timeout: 5000 }).toEqual(end.map(v => `${String(v)}%`))
    expect(await meters(page)).toEqual(end.map(String))
    const valueText = await terminal.locator('[role="meter"]').first().getAttribute('aria-valuetext')
    expect(valueText).toBe(statusRail.reading.replace('{value}', String(end[0])).replace('{tone}', statusRail.calm))
  })

  test('the counter reads step 23 of 23 at the end', async ({ page }) => {
    await page.goto('/')
    await section(page).scrollIntoViewIfNeeded()
    await expect(counter(page)).toHaveText(demo.progress.replace('{step}', '23').replace('{steps}', '23'), { timeout: 5000 })
    await expect(counter(page)).toBeVisible()
    // The 390 view switch stays the 390 layout's alone.
    await expect(section(page).getByRole('tablist', { name: demo.views, includeHidden: true })).toBeHidden()
  })

  test('Pause and Replay set aria-pressed', async ({ page }) => {
    await page.goto('/')
    const pause = button(page, demo.pause)
    await expect(pause).toBeVisible()
    await expect(pause).toHaveAttribute('aria-pressed', 'false')
    await pause.click()
    await expect(pause).toHaveAttribute('aria-pressed', 'true')
    // Paused before 40% in view, the turn stays at its start when it comes into view.
    await section(page).scrollIntoViewIfNeeded()
    await page.waitForTimeout(600)
    await expect(counter(page)).toHaveText(demo.progress.replace('{step}', '0').replace('{steps}', '23'))
    const terminal = section(page).locator('[data-terminal]')
    expect(await terminal.evaluate(el => el.getAnimations({ subtree: true }).every(a => a.playState === 'paused'))).toBe(true)
    await pause.click()
    await expect(pause).toHaveAttribute('aria-pressed', 'false')
    await expect(counter(page)).toHaveText(demo.progress.replace('{step}', '23').replace('{steps}', '23'), { timeout: 5000 })
    // Replay starts over, from the start's reading, and plays.
    await pause.click()
    await button(page, demo.replay).click()
    await expect(pause).toHaveAttribute('aria-pressed', 'false')
    await expect(counter(page)).not.toHaveText(demo.progress.replace('{step}', '23').replace('{steps}', '23'))
    await expect(counter(page)).toHaveText(demo.progress.replace('{step}', '23').replace('{steps}', '23'), { timeout: 5000 })
  })

  test('a click slides the underline from the tab it left over 240 ms; the keyboard swaps at once', async ({ page }) => {
    // Every animation a script starts, recorded as it starts: a 240 ms slide may end before a later read under load.
    await page.addInitScript(() => {
      const seen = new Map<Animation, unknown>()
      const look = () => {
        for (const animation of document.getAnimations()) {
          const { effect } = animation
          // Script animations in the pane's text only: no CSS animation or transition.
          const pane = effect instanceof KeyframeEffect ? effect.target?.closest('pre')?.dataset['paneTab'] : undefined
          if (seen.has(animation) || animation instanceof CSSAnimation || animation instanceof CSSTransition || !pane || !(effect instanceof KeyframeEffect))
            continue
          seen.set(animation, {
            pane,
            duration: effect.getTiming().duration,
            from: effect.getKeyframes()[0]?.['translate']
          })
          document.documentElement.dataset['started'] = JSON.stringify([...seen.values()])
        }
        requestAnimationFrame(look)
      }
      requestAnimationFrame(look)
    })
    await page.goto('/')
    const started = () => page.evaluate((): unknown => JSON.parse(document.documentElement.dataset['started'] ?? '[]'))
    const tabs = section(page).getByRole('tablist', { name: demo.paneTabs })
    await tabs.getByRole('tab', { name: 'FILES 3' }).click()
    // From TIMELINE's place, to the left of FILES 3, over --move.
    await expect.poll(started).toEqual([{ pane: 'files', duration: 240, from: expect.stringMatching(/^-\d+(\.\d+)?px$/) }])
    await page.keyboard.press('ArrowRight')
    await expect(tabs.getByRole('tab', { name: 'SOURCES 2' })).toHaveAttribute('aria-selected', 'true')
    expect(await started()).toHaveLength(1)
  })

  test('Read as text swaps the views', async ({ page }) => {
    await page.goto('/')
    await section(page).scrollIntoViewIfNeeded()
    const read = button(page, demo.readAsText)
    const terminal = section(page).locator('[data-terminal]')
    const version = section(page).locator('[data-text-version]')
    await expect(read).toHaveAttribute('aria-pressed', 'false')
    await read.click()
    await expect(read).toHaveAttribute('aria-pressed', 'true')
    await expect(terminal).toBeHidden()
    await expect(version).toBeVisible()
    await expect(version.getByRole('table')).toBeVisible()
    await expect(version).toContainText(session.answer.lead)
    await read.click()
    await expect(read).toHaveAttribute('aria-pressed', 'false')
    await expect(terminal).toBeVisible()
    await expect(version).toBeHidden()
  })

  // Fix wave item 7: the demo's buttons press (HANDOFF section 10), take the boards' hover (the edge in --line-3), and a
  // pressed one shows it: the surface --line-2 (#2A2A34), the edge --line-3 (#3A3A47); the label stays.
  test('the controls press, hover, and show when they are pressed', async ({ page }) => {
    await page.goto('/')
    const pause = button(page, demo.pause)
    await expect(pause).toBeVisible()
    await Promise.all([demo.pause, demo.replay, demo.readAsText].map(name => expect(button(page, name)).toHaveClass(/\bpress\b/)))
    expect(await colours(pause)).not.toEqual({ surface: 'rgb(42, 42, 52)', edge: 'rgb(58, 58, 71)' })
    await pause.click()
    await page.mouse.move(0, 0)
    await expect(pause).toHaveText(demo.pause)
    await expect.poll(() => colours(pause)).toEqual({ surface: 'rgb(42, 42, 52)', edge: 'rgb(58, 58, 71)' })
    const replay = button(page, demo.replay)
    await replay.hover()
    await expect.poll(() => colours(replay).then(l => l.edge)).toBe('rgb(58, 58, 71)')
  })

  // Fix wave item 5: the unlit tab row, clickable before the turn plays, reads at 4.5:1 (--text-3, #7F7B8B); it lights
  // by an opacity crossfade (DESIGN.md: transform and opacity only), never by animating its colour.
  test('the unlit tab row is --text-3 and lights by opacity alone', async ({ page }) => {
    await page.goto('/')
    const row = section(page).locator('[data-pane-tab="timeline"] [data-light]')
    await expect(section(page).locator('[data-terminal]')).toHaveAttribute('data-play', 'ready')
    const unlit = await row.evaluateAll(list =>
      list.map(el => {
        const layer = getComputedStyle(el, '::after')
        return { colour: layer.color, opacity: layer.opacity, text: layer.content === `"${el.textContent ?? ''}"` }
      })
    )
    expect(unlit.length).toBeGreaterThan(0)
    for (const layer of unlit) expect(layer).toEqual({ colour: 'rgb(127, 123, 139)', opacity: '1', text: true })
    await section(page).scrollIntoViewIfNeeded()
    await expect(section(page).locator('[data-terminal]')).toHaveAttribute('data-play', 'on')
    const animated = await section(page)
      .locator('[data-terminal]')
      .evaluate(el =>
        el
          .getAnimations({ subtree: true })
          .map(a => a.effect)
          .flatMap(e =>
            e instanceof KeyframeEffect && e.target?.hasAttribute('data-light')
              ? e.getKeyframes().flatMap(k => Object.keys(k).filter(p => !['offset', 'easing', 'composite', 'computedOffset'].includes(p)))
              : []
          )
      )
    expect(animated.length).toBeGreaterThan(0)
    expect(new Set(animated)).toEqual(new Set(['opacity']))
  })

  // Review I1: the swap must not restart the turn. A finished turn comes back finished, the counter where it was; a
  // paused one comes back as it was paused, not blank at its first keyframe.
  for (const paused of [false, true]) {
    test(`Read as text and back keeps the finished turn${paused ? ', paused' : ''}`, async ({ page }) => {
      await page.goto('/')
      await section(page).scrollIntoViewIfNeeded()
      const end = demo.progress.replace('{step}', '23').replace('{steps}', '23')
      const terminal = section(page).locator('[data-terminal]')
      await expect(counter(page)).toHaveText(end, { timeout: 5000 })
      await expect.poll(() => terminal.evaluate(el => el.getAnimations({ subtree: true }).every(a => a.playState === 'finished'))).toBe(true)
      if (paused) await button(page, demo.pause).click()
      const read = button(page, demo.readAsText)
      await read.click()
      await expect(terminal).toBeHidden()
      await read.click()
      await expect(terminal).toBeVisible()
      await expect(counter(page)).toHaveText(end)
      const unlanded = await terminal.locator('[data-land]').evaluateAll(list => list.filter(el => getComputedStyle(el).opacity !== '1').length)
      expect(unlanded).toBe(0)
      expect(await terminal.evaluate(el => el.getAnimations({ subtree: true }).filter(a => a.playState === 'running').length)).toBe(0)
    })
  }
})

test.describe('the demo player under reduced motion', () => {
  test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })

  test('reduced motion shows the finished turn at once', async ({ page }) => {
    await page.goto('/')
    await section(page).scrollIntoViewIfNeeded()
    const end = [session.statusLine.context, session.statusLine.fiveHour, session.statusLine.week]
    expect(await rail(page)).toEqual(end.map(v => `${String(v)}%`))
    const terminal = section(page).locator('[data-terminal]')
    await expect(terminal.locator('[data-conversation]')).toContainText(session.receipt.counts)
    await page.waitForTimeout(300)
    expect(await terminal.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0)
    // Every landed row is drawn.
    expect(await terminal.locator('[data-land]').evaluateAll(list => list.filter(el => getComputedStyle(el).opacity !== '1').length)).toBe(0)
  })

  // Fix wave item 6 (PRODUCT.md: the whole story intact under reduced motion): the pane's tabs and Read as text work,
  // the tabs swap with no slide; only the playback's controls, Pause and Replay, stay hidden.
  test('reduced motion keeps the tabs and Read as text, without Pause or Replay', async ({ page }) => {
    await page.goto('/')
    await section(page).scrollIntoViewIfNeeded()
    const tabs = section(page).getByRole('tablist', { name: demo.paneTabs })
    await tabs.getByRole('tab', { name: 'FILES 3' }).click()
    await expect(tabs.getByRole('tab', { name: 'FILES 3' })).toHaveAttribute('aria-selected', 'true')
    await expect(section(page).locator('[data-pane-tab="files"]')).toBeVisible()
    // No slide: no animation but the section's own entering transitions.
    expect(await section(page).evaluate(el => el.getAnimations({ subtree: true }).filter(a => !(a instanceof CSSTransition)).length)).toBe(0)
    await expect(section(page).getByRole('button', { name: demo.pause, includeHidden: true })).toBeHidden()
    await expect(section(page).getByRole('button', { name: demo.replay, includeHidden: true })).toBeHidden()
    await button(page, demo.readAsText).click()
    await expect(section(page).locator('[data-text-version]')).toBeVisible()
    await expect(section(page).locator('[data-terminal]')).toBeHidden()
  })
})

for (const width of [599, 390]) {
  test.describe(`the demo player at ${String(width)}`, () => {
    test.use({ viewport: { width, height: 844 } })

    test('below 600 there is no Replay', async ({ page }) => {
      await page.goto('/')
      await section(page).scrollIntoViewIfNeeded()
      await expect(button(page, demo.pause)).toBeVisible()
      await expect(button(page, demo.readAsText)).toBeVisible()
      await expect(section(page).getByRole('button', { name: demo.replay, includeHidden: true })).toBeHidden()
    })
  })
}

// Two heights, so the rule cannot hang on where an observer's thresholds happen to fall (review N1).
for (const height of [320, 300]) {
  test.describe(`the demo player on a 568 x ${String(height)} window, shorter than 40% of the section`, () => {
    test.use({ viewport: { width: 568, height } })

    test('the turn plays once the section fills the window', async ({ page }) => {
      await page.goto('/')
      const best = await section(page).evaluate(el => el.getBoundingClientRect().height)
      // 40% of the section is out of reach here: only the window's height can show.
      expect(height / best).toBeLessThan(0.4)
      // Scrolled 1 px a frame, as a slow visitor scrolls, from 200 px shown until the section's top meets the window's:
      // a jump would let an observer see the end state at once, and a coarser step could skip past where it stops.
      await section(page).evaluate(
        el =>
          new Promise<void>(done => {
            scrollBy(0, el.getBoundingClientRect().top - innerHeight + 200)
            const step = () => {
              if (el.getBoundingClientRect().top <= 0) return done()
              scrollBy(0, 1)
              requestAnimationFrame(step)
            }
            requestAnimationFrame(step)
          })
      )
      await expect(counter(page)).toHaveText(demo.progress.replace('{step}', '23').replace('{steps}', '23'), { timeout: 5000 })
      // The receipt's beat lands last, after the steps: every row drawn.
      await expect
        .poll(() =>
          section(page)
            .locator('[data-land]')
            .evaluateAll(list => list.filter(el => getComputedStyle(el).opacity !== '1').length)
        )
        .toBe(0)
    })
  })
}

test.describe('the demo player at 600', () => {
  test.use({ viewport: { width: 600, height: 844 } })

  test('Replay shows from 600', async ({ page }) => {
    await page.goto('/')
    await section(page).scrollIntoViewIfNeeded()
    await expect(button(page, demo.replay)).toBeVisible()
  })
})
