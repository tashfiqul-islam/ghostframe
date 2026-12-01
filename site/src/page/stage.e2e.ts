import { expect, test, type Page } from '@playwright/test'

// A stage's frame is positioned against the body, so it spans the page exactly (Stage.astro): no positioned box may sit
// between a stage and the body, unless it spans the page too (the 404's board does). These hold every staged page to
// that.
const STAGED = ['/', '/404.html']

/** Each stage frame's left edge and width, and the page's width without a scrollbar. */
const frames = (page: Page) =>
  page.locator('[data-stage-frame]').evaluateAll(list => ({
    page: document.documentElement.clientWidth,
    frames: list.map(frame => {
      const box = frame.getBoundingClientRect()
      return { left: box.left, width: box.width }
    })
  }))

test.describe('a stage', () => {
  for (const path of STAGED) {
    for (const width of [1024, 1280, 1439]) {
      test(`on ${path} spans the page exactly at ${width}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 })
        await page.goto(path)
        const seen = await frames(page)
        expect(seen.frames.length).toBeGreaterThan(0)
        expect(seen.frames).toEqual(seen.frames.map(() => ({ left: 0, width: seen.page })))
      })
    }
  }

  test('the check sees a frame that a positioned box between the stage and the body narrows', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/')
    await page.locator('[data-stage]').evaluate(stage => {
      if (!stage.parentElement) throw new Error('the stage has no parent')
      stage.parentElement.style.position = 'relative'
    })
    const seen = await frames(page)
    expect(seen.frames).not.toEqual(seen.frames.map(() => ({ left: 0, width: seen.page })))
  })
})
