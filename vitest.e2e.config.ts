import { defineConfig } from 'vitest/config'

// E2E tier — HTTP checks against a RUNNING server (dev or preview). The base
// URL comes from E2E_BASE_URL (default http://127.0.0.1:3000); the suite skips
// itself with a printed reason when nothing is listening, so a bare
// `pnpm test:e2e` on a cold box does not produce a misleading red run.
//
// Start the target first, e.g.:
//   pnpm build && PORT=3000 node .output/server/index.mjs &
//   pnpm test:e2e
export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    include: ['tests/e2e/**/*.e2e.test.ts'],
    exclude: ['**/node_modules/**', '**/.git/**'],
    testTimeout: 30000,
    hookTimeout: 30000
  }
})
