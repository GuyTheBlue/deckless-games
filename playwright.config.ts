import { defineConfig, devices } from '@playwright/test'

/**
 * Browser E2E suite — real Chrome against the real Nuxt app + a dedicated
 * PocketBase test instance (kanban:t_44072903@deckless-games).
 *
 * `scripts/e2e-stack.mjs` (Playwright's webServer) starts:
 *   - PocketBase on E2E_PB_PORT (default 8190) with a FRESH data dir,
 *     superuser upserted, migrations applied + 1180 Friends questions imported
 *   - Nuxt dev server on E2E_PORT (default 3100) pointed at THAT PocketBase
 * and tears both down + deletes the temp data dir when the run ends.
 *
 * Local Chrome (`channel: 'chrome'`) is used because Playwright 1.62+ no
 * longer ships a Chromium build for macOS 13 — Google Chrome is installed.
 *
 * Run:  pnpm test:e2e:browser
 */
const APP_PORT = Number(process.env.E2E_PORT || 3100)
const PB_PORT = Number(process.env.E2E_PB_PORT || 8190)
const BASE_URL = process.env.E2E_BASE_URL || `http://127.0.0.1:${APP_PORT}`

export default defineConfig({
  testDir: './tests/e2e/browser',
  testMatch: '**/*.spec.ts',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  timeout: 90_000,
  expect: { timeout: 20_000 },
  reporter: [['list']],
  use: {
    baseURL: BASE_URL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure'
  },
  globalTeardown: './tests/e2e/browser/global-teardown.ts',
  webServer: {
    command: 'node scripts/e2e-stack.mjs',
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
    env: {
      E2E_PORT: String(APP_PORT),
      E2E_PB_PORT: String(PB_PORT),
      E2E_PB_EMAIL: process.env.E2E_PB_EMAIL || 'admin@example.com',
      E2E_PB_PASSWORD: process.env.E2E_PB_PASSWORD || 'admin123',
      E2E_NUXT_MODE: process.env.E2E_NUXT_MODE || 'dev'
    }
  },
  projects: [
    {
      name: 'chrome',
      use: { ...devices['Desktop Chrome'], channel: 'chrome' }
    }
  ]
})
