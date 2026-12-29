import { defineVitestConfig } from '@nuxt/test-utils/config'

// Unit tier — same config as the default suite, kept as its own file so the
// three tiers stay explicit: unit / e2e (and integration when PocketBase lands).
export default defineVitestConfig({
  test: {
    environment: 'happy-dom',
    globals: true,
    // Page-mount tests (Nuxt test-utils under happy-dom) exceed the 5s default
    // when the suite runs in parallel — raise the per-test budget.
    testTimeout: 30000,
    setupFiles: ['./vitest.setup.ts'],
    include: ['tests/unit/**/*.test.ts', '**/*.test.ts', '**/*.spec.ts'],
    exclude: ['**/*.integration.test.ts', '**/*.e2e.test.ts', 'tests/e2e/browser/**', '**/node_modules/**', '**/.git/**']
  }
})
