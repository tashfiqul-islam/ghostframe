import { describe, expect, test } from 'bun:test'
import { isPlaceholderOrigin, originFrom, siteOrigin } from './site'

describe('siteOrigin', () => {
  test('fails the build while the origin is unset', () => {
    expect(() => siteOrigin('')).toThrow('the site origin is empty: set the repository variable SITE_ORIGIN')
  })

  test('accepts only an https origin', () => {
    expect(() => siteOrigin('http://ghostframe.example')).toThrow('the site origin must be https://, not "http://ghostframe.example"')
  })

  test('drops a trailing slash, so paths join with one', () => {
    expect(siteOrigin('https://ghostframe.example/')).toBe('https://ghostframe.example')
  })

  test('refuses a path, which canonical URLs would repeat', () => {
    expect(() => siteOrigin('https://example.dev/site')).toThrow('the site origin is scheme and host only, not "https://example.dev/site"')
  })
})

// The owner's repository variable SITE_ORIGIN; GitHub passes an unset variable as an empty string.
describe('originFrom', () => {
  test('keeps the workers.dev stand-in while SITE_ORIGIN is unset or empty', () => {
    expect(originFrom({})).toBe('https://ghostframe.example.workers.dev')
    expect(originFrom({ SITE_ORIGIN: '' })).toBe('https://ghostframe.example.workers.dev')
  })

  test('reads SITE_ORIGIN through siteOrigin', () => {
    expect(originFrom({ SITE_ORIGIN: 'https://site.example.org/' })).toBe('https://site.example.org')
    expect(() => originFrom({ SITE_ORIGIN: 'http://site.example.org' })).toThrow('the site origin must be https://, not "http://site.example.org"')
  })
})

describe('isPlaceholderOrigin', () => {
  test('flags the stand-in, localhost and the reserved test names (RFC 2606)', () => {
    for (const value of ['https://ghostframe.example.workers.dev', 'https://localhost', 'https://a.example', 'https://a.invalid', 'https://a.test']) {
      expect(isPlaceholderOrigin(value)).toBe(true)
    }
  })

  test('passes a real host', () => {
    for (const value of ['https://site.example.org', 'https://ghostframe.dev', 'https://a.testing.dev', 'https://other.workers.dev']) {
      expect(isPlaceholderOrigin(value)).toBe(false)
    }
  })
})
