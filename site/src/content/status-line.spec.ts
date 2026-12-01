import { expect, test } from 'bun:test'
import { resolve } from 'node:path'
import { readSiteData } from '#build/site-data/site-data'
import { eyeThresholds, toneOf } from './status-line'

test("the site's eye thresholds are the status line's", () => {
  expect(eyeThresholds).toEqual(readSiteData(resolve(import.meta.dir, '..', '..', '..')).facts.eyeThresholds)
})

test('a usage is calm under busy, busy under hot, and hot from there', () => {
  const at = { busy: 60, hot: 85 }
  expect([0, 59, 60, 84, 85, 100].map(v => toneOf(v, at))).toEqual(['calm', 'calm', 'busy', 'busy', 'hot', 'hot'])
})
