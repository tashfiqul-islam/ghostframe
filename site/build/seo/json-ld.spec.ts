import { expect, test } from 'bun:test'
import { join } from 'node:path'
import { readSiteData } from '../site-data/site-data'
import { landingJsonLd } from './json-ld'

const { facts } = readSiteData(join(import.meta.dir, '..', 'site-data', 'fixtures', 'repo'))
const origin = 'https://ghostframe.example.workers.dev'
const description = 'A Claude Code plugin: a turn timeline, a docked pane and a status line.'

test("the landing page's JSON-LD: the site, and the plugin from the facts, with no offers and no rating", () => {
  expect(JSON.parse(landingJsonLd(facts, { origin, description }))).toEqual({
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebSite', name: 'ghostframe', url: 'https://ghostframe.example.workers.dev/' },
      {
        '@type': 'SoftwareApplication',
        name: 'ghostframe',
        description: 'A Claude Code plugin: a turn timeline, a docked pane and a status line.',
        applicationCategory: 'DeveloperApplication',
        softwareVersion: '1.0.0',
        license: 'MIT',
        url: 'https://ghostframe.example.workers.dev/',
        codeRepository: 'https://github.com/tashfiqul-islam/ghostframe',
        // "below" is exclusive: 2.2.0 itself is outside the range (fix wave item 26; llms.txt says the same).
        softwareRequirements: 'Claude Code 2.1.329 or later, below 2.2.0'
      }
    ]
  })
})

test('a "<" in any value is escaped, so the text can never close its <script>', () => {
  const text = landingJsonLd(facts, { origin, description: 'ends </script><b>' })
  expect(text).not.toContain('<')
  expect(JSON.parse(text)['@graph'][1].description).toBe('ends </script><b>')
})
