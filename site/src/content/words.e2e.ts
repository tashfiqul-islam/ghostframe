import { expect, test } from '@playwright/test'

import { type Wording, words } from './words'

const { text: long, short } = words.demo.lede

test.describe('a string with a short variant for phones', () => {
  test('reads the full string on a wide screen, and only that one', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/')
    await expect(page.getByText(long)).toBeVisible()
    await expect(page.getByText(short)).toBeHidden()
    expect(await page.locator('[data-demo-lede]').ariaSnapshot()).toBe(`- paragraph: ${long}`)
  })

  test('reads the short string on a phone, and only that one', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/')
    await expect(page.getByText(short)).toBeVisible()
    await expect(page.getByText(long)).toBeHidden()
    expect(await page.locator('[data-demo-lede]').ariaSnapshot()).toBe(`- paragraph: ${short}`)
  })
})

// The landing page's sections, by id (HANDOFF section 6), each with its heading and, where it has one, its lede. The
// hero's heading is the page's h1, which the hero task sets.
const sections: { id: string; heading: readonly string[]; lede?: Wording }[] = [
  { id: 'anatomy', heading: words.anatomy.heading, lede: words.anatomy.lede },
  { id: 'demo', heading: words.demo.heading, lede: words.demo.lede },
  { id: 'cockpit', heading: words.features.heading },
  { id: 'status-line', heading: words.statusLine.heading, lede: words.statusLine.lede },
  { id: 'ghost', heading: words.ghost.heading },
  { id: 'install', heading: words.install.heading },
  { id: 'compatibility', heading: words.compatibility.heading, lede: words.compatibility.lede },
  { id: 'how-it-works', heading: words.howItWorks.heading, lede: words.howItWorks.lede },
  { id: 'privacy', heading: words.privacy.heading },
  { id: 'faq', heading: words.faq.heading }
]
const longOf = (w: Wording) => (typeof w === 'string' ? w : w.text)
const shortOf = (w: Wording) => (typeof w === 'string' ? w : w.short)

for (const [width, height, read] of [
  [1440, 900, longOf],
  [390, 844, shortOf]
] as const) {
  for (const { id, heading, lede } of sections) {
    test(`at ${width} #${id}'s heading${lede ? ' and lede read' : ' reads'} the ${width === 1440 ? 'long' : 'short'} text`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await page.goto('/')
      const section = page.locator(`section#${id}`)
      // The 390 boards print every heading as the 1440 boards do; only the line breaks differ.
      await expect(section.getByRole('heading', { level: 2 })).toHaveText(heading.join(' '))
      if (lede) expect(await section.locator('[data-lede], [data-demo-lede]').ariaSnapshot()).toBe(`- paragraph: ${read(lede)}`)
    })
  }
}
