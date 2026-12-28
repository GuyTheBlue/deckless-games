import { defineVitestConfig } from '@nuxt/test-utils/config'

// Unit tier — same config as the default suite, kept as its own file so the
// three tiers stay explicit: unit / e2e (and integration when PocketBase lands).
export default defineVitestConfig({
  test: {
    environment: 'happy-dom',
    globals: true,
    setupFiles: ['./vitest.setup.ts'],
    include: ['tests/unit/**/*.test.ts', '**/*.test.ts', '**/*.spec.ts'],
    exclude: ['**/*.integration.test.ts', '**/*.e2e.test.ts', 'tests/e2e/browser/**', '**/node_modules/**', '**/.git/**']
  }
})
