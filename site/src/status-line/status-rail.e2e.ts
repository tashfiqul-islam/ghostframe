import { expect, test } from '@playwright/test'

import { words } from '../content/words'

const { statusRail, notFound } = words

test('the 404 draws the status rail empty: the slot, its words and three tiles with no reading', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/404.html')
  const rail = page.locator('[data-status-rail]')
  await expect(rail.getByText(statusRail.empty)).toBeVisible()
  await expect(rail.getByText(statusRail.docked)).toBeVisible()
  await expect(rail.locator('[data-slot]')).toBeVisible()
  await expect(rail.getByText(notFound.code, { exact: true })).toBeVisible()
  const tiles = rail.getByRole('img')
  await expect(tiles).toHaveCount(3)
  await Promise.all(
    [statusRail.context, statusRail.fiveHour, statusRail.week].flatMap((tile, i) => [
      expect(tiles.nth(i)).toHaveAccessibleName(statusRail.unknown.replace('{tile}', tile)),
      expect(tiles.nth(i)).toContainText(statusRail.none)
    ])
  )
})
