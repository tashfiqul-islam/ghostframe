import { expect, test, type Page } from '@playwright/test'

// The eye slip (HANDOFF 6.2): the red crossfade (hot), the swell (jit) and each pupil's tightening (pc), a 13 s loop.

/** The names of the animations running on the hero mascot and inside it, sorted. */
const running = (page: Page) =>
  page.locator('[data-mascot]').evaluate(mascot =>
    mascot
      .getAnimations({ subtree: true })
      .filter(a => a.playState === 'running')
      .map(a => (a instanceof CSSAnimation ? a.animationName : a.id))
      .toSorted()
  )

test.describe('the eye slip', () => {
  test("fetches its red copy late and at low priority, never ahead of the page's own", async ({ page }) => {
    await page.goto('/')
    const red = page.locator('[data-mascot] img.slip-hot')
    await expect(red).toHaveAttribute('loading', 'lazy')
    await expect(red).toHaveAttribute('fetchpriority', 'low')
  })

  test('runs on the mascot, its red copy and both pupils with motion allowed', async ({ page }) => {
    await page.goto('/')
    await expect.poll(() => running(page)).toEqual(['hot', 'jit', 'pc', 'pc'])
  })

  test('never runs under reduced motion or motion off', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    await expect(page.locator('[data-mascot]')).toHaveCount(1)
    expect(await running(page)).toEqual([])

    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await expect.poll(() => running(page)).toEqual(['hot', 'jit', 'pc', 'pc'])
    await page.locator('[data-motion-switch]').click()
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'off')
    expect(await running(page)).toEqual([])
  })
})
