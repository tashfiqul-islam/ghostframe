// The meters boot (GLOSSARY: meters boot; HANDOFF 7.3; Motion "after a copy in Install"): after any copy in the install
// section its status line redraws each meter, segment by segment, 30 ms apart, left to right; under reduced motion the
// meters stay filled.
import { expect, test, type Locator, type Page } from '@playwright/test'

import { words } from '../content/words'

const meters = (page: Page) => page.locator('section#install [data-meters-boot] [role="meter"]')

/**
 * Opens the page with its animation clock stopped (DevTools' animation playback rate, 0): on a busy machine a boot of
 * 330 ms could end before a test reads it, and an ended boot leaves document.getAnimations().
 */
async function open(page: Page): Promise<void> {
  await page.goto('/')
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Animation.enable')
  await cdp.send('Animation.setPlaybackRate', { playbackRate: 0 })
}

/**
 * Presses a copy button and waits for COPIED: the clipboard write is asynchronous, and the boot starts on the copy it
 * confirms (copy-button.ts says `copied` before the label changes), so reading the meters right after the click races it.
 */
async function copyWith(button: Locator): Promise<void> {
  await button.click()
  await expect(button).toHaveText(words.copy.copied)
}

/** Each install meter's boot: its lit width in segments (8 px each), and its animations' count, duration and steps. */
const boots = (page: Page) =>
  meters(page).evaluateAll(list =>
    list.map(meter => {
      const lit = parseFloat(getComputedStyle(meter, '::before').width)
      const mine = document
        .getAnimations()
        .filter(a => a.effect instanceof KeyframeEffect && a.effect.target === meter && a.effect.pseudoElement === '::before')
      const timing = mine[0]?.effect?.getTiming()
      return { segments: Math.ceil(lit / 8), count: mine.length, duration: timing?.duration, easing: timing?.easing }
    })
  )

test.describe('the meters boot', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test.beforeEach(async ({ context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  })

  // Each of the section's four copy buttons: step 1's two, step 2's and the undo's.
  for (const [name, at] of [
    ['step 1, first', 0],
    ['step 1, second', 1],
    ['step 2', 2],
    ['the undo', 3]
  ] as const) {
    test(`any copy here redraws the meters 30 ms per segment: ${name}`, async ({ page }) => {
      await open(page)
      await expect(meters(page)).toHaveCount(3)
      // At rest, nothing draws.
      expect((await boots(page)).map(b => b.count)).toEqual([0, 0, 0])
      await copyWith(page.locator('section#install').getByRole('button', { name: words.copy.label }).nth(at))
      for (const boot of await boots(page)) {
        expect(boot.segments).toBeGreaterThan(0)
        expect(boot.count).toBe(1)
        expect(boot.duration).toBe(boot.segments * 30)
        expect(boot.easing).toBe(`steps(${String(boot.segments)})`)
      }
    })
  }

  test('a second copy restarts the boot, one per meter', async ({ page }) => {
    await open(page)
    const copy = page.locator('section#install').getByRole('button', { name: words.copy.label })
    await copyWith(copy.first())
    await copyWith(copy.last())
    // The first boot cancelled, the second running: one each.
    expect((await boots(page)).map(b => b.count)).toEqual([1, 1, 1])
  })

  test('the segments draw in left to right, one each 30 ms', async ({ page }) => {
    await open(page)
    await copyWith(page.locator('section#install [data-step="2"]').getByRole('button', { name: words.copy.label }))
    // Held 2 segments in: the lit run starts at the meter's left edge and reaches 2 segments, on the segment grid.
    const shift = await meters(page)
      .first()
      .evaluate(meter => {
        const boot = document.getAnimations().find(a => a.effect instanceof KeyframeEffect && a.effect.target === meter)
        if (!boot) throw new Error('no boot')
        boot.pause()
        boot.currentTime = 2 * 30 + 1
        const lit = parseFloat(getComputedStyle(meter, '::before').width)
        return { lit, x: new DOMMatrix(getComputedStyle(meter, '::before').transform).e }
      })
    expect(shift.x).toBe(-(Math.ceil(shift.lit / 8) - 2) * 8)
  })

  test('a copy before the first-frame task, which never runs here, still boots the meters', async ({ page }) => {
    // The head script marks the first frame from a frame callback (motion/head.ts); with none, the page stays as it is
    // between its first paint and that task.
    await page.addInitScript(() => {
      window.requestAnimationFrame = () => 0
    })
    await open(page)
    await expect(page.locator('html')).not.toHaveAttribute('data-painted')
    await copyWith(page.locator('section#install [data-undo]').getByRole('button', { name: words.copy.label }))
    expect((await boots(page)).map(b => b.count)).toEqual([1, 1, 1])
  })

  test('a copy outside the section draws nothing', async ({ page }) => {
    await open(page)
    await copyWith(page.locator('section#top').getByRole('button', { name: words.copy.label }))
    expect((await boots(page)).map(b => b.count)).toEqual([0, 0, 0])
  })

  test('a copy the clipboard refuses draws nothing: the boot follows a copy, not a press', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new DOMException('denied', 'NotAllowedError')) } })
    })
    await open(page)
    const copy = page.locator('section#install [data-undo]').getByRole('button', { name: words.copy.label })
    await copy.click()
    await expect(copy).toHaveText(words.copy.blocked)
    expect((await boots(page)).map(b => b.count)).toEqual([0, 0, 0])
  })

  test('reduced motion fills them at once', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await open(page)
    await copyWith(page.locator('section#install [data-undo]').getByRole('button', { name: words.copy.label }))
    expect((await boots(page)).map(b => b.count)).toEqual([0, 0, 0])
    // Filled: each meter lit to its value.
    const filled = await meters(page).evaluateAll(list =>
      list.map(el => ({
        lit: parseFloat(getComputedStyle(el, '::before').width),
        full: (el.clientWidth * Number(el.getAttribute('aria-valuenow'))) / 100
      }))
    )
    for (const { lit, full } of filled) expect(lit).toBeCloseTo(full, 0)
  })
})
