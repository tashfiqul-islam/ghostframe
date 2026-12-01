// `bun build/checks/run.ts`: the post-build checks over the real site. Exits 1 with every finding.
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { builtFile, builtPages } from '#build/page-text/pages'
import { checkSite, firstPaintSizes, INLINE_CSS_GZIP_BUDGET, PAGE_GZIP_BUDGET } from './checks'

const site = resolve(import.meta.dir, '..', '..')
const findings = checkSite({ site, repo: resolve(site, '..') })
for (const finding of findings) console.error(finding)
if (findings.length > 0) process.exit(1)
// How far each page sits from its first-paint budgets, so drift shows before a check or Lighthouse fails on it.
for (const page of builtPages(join(site, 'dist'))) {
  const { page: bytes, styles } = firstPaintSizes(readFileSync(builtFile(join(site, 'dist'), page), 'utf8'))
  console.log(`${page}: page ${bytes} of ${PAGE_GZIP_BUDGET} B gzipped, inline styles ${styles} of ${INLINE_CSS_GZIP_BUDGET} B`)
}
console.log('site checks: no findings')
