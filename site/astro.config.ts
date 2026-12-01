import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'astro/config'
import { BELOW_FOLD, groupOf, placeBelowFold } from '#build/css/below-fold'
import { joinStyles, mergeValueStyles } from '#build/css/value-styles'
import { builtFile, builtPages } from '#build/page-text/pages'

// Rolldown finds a tsconfig per file and, for a file site/tsconfig.json does not include (Astro's virtual page modules),
// walks up to the repo's own, which extends engine types a fresh checkout lacks. Naming site's stops the walk.
const tsconfig = fileURLToPath(new URL('./tsconfig.json', import.meta.url))

export default defineConfig({
  output: 'static',
  trailingSlash: 'always',
  // The render path (docs/design/website/stack.md; build/css/below-fold.ts): the first viewport's styles inline, so
  // first paint waits for the page alone; each below-fold section's styles in their own stylesheet, linked in <body>
  // before the section.
  build: { format: 'directory', inlineStylesheets: 'auto' },
  // After the build, each page's below-fold links move into <body>, its value styles merge into one <style>, and the
  // head's adjacent styles join into one: one CSP hash per page.
  integrations: [
    {
      name: 'page-styles',
      hooks: {
        'astro:build:done': ({ dir }) => {
          const dist = fileURLToPath(dir)
          for (const page of builtPages(dist)) {
            const file = builtFile(dist, page)
            writeFileSync(file, joinStyles(mergeValueStyles(placeBelowFold(readFileSync(file, 'utf8')))))
          }
        }
      }
    }
  ],
  vite: {
    tsconfig,
    // The dep scan and optimizer build with optimizeDeps.rolldownOptions, which does not inherit vite.tsconfig.
    optimizeDeps: { rolldownOptions: { tsconfig } },
    // Every stylesheet inline except the below-fold groups; scripts keep Vite's default (inline under 4 KB).
    build: { assetsInlineLimit: (path: string) => (path.endsWith('.css') ? groupOf(path) === undefined : undefined) },
    environments: {
      // Astro builds a page's stylesheets from the prerender build's chunks: one chunk per group, one stylesheet each.
      prerender: {
        build: {
          rolldownOptions: {
            output: {
              codeSplitting: {
                groups: BELOW_FOLD.map(g => ({ name: g.name, test: (id: string) => g.modules.test(id) && /[?&]type=style\b|\.css$/.test(id) }))
              }
            }
          }
        }
      }
    }
  }
})
