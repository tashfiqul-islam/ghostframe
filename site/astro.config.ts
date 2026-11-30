import { fileURLToPath } from 'node:url'
import { defineConfig } from 'astro/config'

// Rolldown finds a tsconfig per file and, for a file site/tsconfig.json does not include (Astro's virtual page modules),
// walks up to the repo's own, which extends engine types a fresh checkout lacks. Naming site's stops the walk.
const tsconfig = fileURLToPath(new URL('./tsconfig.json', import.meta.url))

export default defineConfig({
  output: 'static',
  trailingSlash: 'always',
  // Every page carries its own styles inline: first paint then waits for the page alone, not for stylesheet requests
  // behind it (build/checks/checks.ts says why, with the numbers). The CSP hashes each <style> (build/headers).
  build: { format: 'directory', inlineStylesheets: 'always' },
  // The dep scan and optimizer build with optimizeDeps.rolldownOptions, which does not inherit vite.tsconfig.
  vite: { tsconfig, optimizeDeps: { rolldownOptions: { tsconfig } } }
})
