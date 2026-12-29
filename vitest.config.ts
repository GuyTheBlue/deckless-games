import { defineVitestConfig } from '@nuxt/test-utils/config'

// Default suite = unit tests (happy-dom). E2E lives in its own config.
export default defineVitestConfig({
  test: {
    environment: 'happy-dom',
    globals: true,
    // Page-mount tests (Nuxt test-utils under happy-dom) exceed the 5s default
    // when the suite runs in parallel — raise the per-test budget.
    testTimeout: 30000,
    setupFiles: ['./vitest.setup.ts'],
    include: ['**/*.test.ts', '**/*.spec.ts'],
    exclude: ['**/*.integration.test.ts', '**/*.e2e.test.ts', 'tests/e2e/browser/**', '**/node_modules/**', '**/.git/**']
  }
})
