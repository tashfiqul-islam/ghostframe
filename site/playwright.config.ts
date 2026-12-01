import { defineConfig, devices } from '@playwright/test'

const desktop = { ...devices['Desktop Chrome'], channel: 'chrome' }
const engines = /[\\/]tests[\\/]engines\.e2e\.ts$/

// Browser-level tests run against the built site, served the way the host serves it.
export default defineConfig({
  // Each piece's browser test sits beside it in src/; whole-site tests live in tests/.
  testDir: '.',
  testMatch: ['src/**/*.e2e.ts', 'tests/**/*.e2e.ts'],
  // CI prints the browser's GPU once (tests/gpu-info.ts). A failed test keeps its trace locally; CI does not upload it,
  // and the timing tests (inp, glyph-field) run untraced because tracing slows them.
  ...(process.env['CI'] ? { globalSetup: './tests/gpu-info.ts' } : {}),
  // Every test's line and duration, in CI too (its default is dots): a slow runner or a slow test shows in the log.
  reporter: 'list',
  use: { baseURL: 'http://localhost:4400', trace: 'retain-on-failure' },
  // The timing tests (tagged @timing: tests/inp.e2e.ts, the glyph field's long-frame test and the copy button's and
  // nav frame's ten-load transition tests) measure the page's main thread and frames or race ten loads, so they run in
  // their own project, one at a time, once every other test is done: sibling workers competing for the CPU are not
  // what they measure (tests/playwright-config.spec.ts holds this).
  // Firefox and Safari (ADR 0033) run tests/engines.e2e.ts alone, on demand (`mise run e2e-engines`); CI downloads no
  // browser, so it never runs them, and Chrome's projects never run that spec.
  projects: [
    { name: 'desktop', grepInvert: /@timing/, testIgnore: engines, use: desktop },
    { name: 'timing', grep: /@timing/, fullyParallel: false, workers: 1, dependencies: ['desktop'], use: desktop },
    { name: 'firefox', testMatch: engines, use: devices['Desktop Firefox'] },
    { name: 'webkit', testMatch: engines, use: devices['Desktop Safari'] }
  ],
  webServer: { command: 'bun tests/serve.ts dist 4400', url: 'http://localhost:4400/__health', reuseExistingServer: false }
})
