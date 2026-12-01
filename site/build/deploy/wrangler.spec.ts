// The Worker serves dist/ and nothing else (ADR 0020), on the one host the site's origin names: wrangler.jsonc names no
// host, and the deploy task attaches the origin's host as a Custom Domain (`wrangler deploy --domain`).
import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'astro/zod'
import { origin } from '../../src/site'
import { deployArgs } from './deploy'

const site = join(import.meta.dir, '..', '..')
const config = z.record(z.string(), z.unknown()).parse(Bun.JSONC.parse(readFileSync(join(site, 'wrangler.jsonc'), 'utf8')))
const task = z.object({ run: z.string() })
const { tasks } = z.object({ tasks: z.object({ deploy: task, 'deploy-check': task }) }).parse(Bun.TOML.parse(readFileSync(join(site, 'mise.toml'), 'utf8')))

test('the Worker is assets-only', () => {
  expect(config).not.toHaveProperty('main')
  expect(config['assets']).toEqual({ directory: './dist/', not_found_handling: '404-page', html_handling: 'auto-trailing-slash' })
})

test('the config names no host, and serves no workers.dev or preview copy', () => {
  expect(config).not.toHaveProperty('routes')
  expect(config['workers_dev']).toBe(false)
  expect(config['preview_urls']).toBe(false)
})

test("the deploy attaches the origin's host as its Custom Domain", () => {
  expect(deployArgs('https://site.example.org', [])).toEqual(['wrangler', 'deploy', '--domain', 'site.example.org'])
  expect(deployArgs(origin, ['--dry-run'])).toEqual(['wrangler', 'deploy', '--domain', new URL(origin).host, '--dry-run'])
})

// Pull requests dry-run the deploy with the stand-in origin; only the real deploy needs the owner's.
test('the deploy refuses a placeholder origin, and its dry run allows one', () => {
  const refusal = 'the site origin is still a placeholder: set the repository variable SITE_ORIGIN'
  expect(() => deployArgs('https://ghostframe.example.workers.dev', [])).toThrow(refusal)
  expect(() => deployArgs('https://a.test', ['--verbose'])).toThrow(refusal)
  expect(deployArgs('https://ghostframe.example.workers.dev', ['--dry-run'])).toEqual([
    'wrangler',
    'deploy',
    '--domain',
    'ghostframe.example.workers.dev',
    '--dry-run'
  ])
})

// The dry run goes through the same script, so CI proves the deploy's own command on every pull request.
test('the deploy task and its dry run run the deploy script', () => {
  expect(tasks.deploy.run).toBe('bun build/deploy/deploy.ts')
  expect(tasks['deploy-check'].run).toBe('bun build/deploy/deploy.ts --dry-run')
})
