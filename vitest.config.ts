import { defineVitestConfig } from '@nuxt/test-utils/config'

// Default suite = unit tests (happy-dom). E2E lives in its own config.
export default defineVitestConfig({
  test: {
    environment: 'happy-dom',
    globals: true,
    setupFiles: ['./vitest.setup.ts'],
    include: ['**/*.test.ts', '**/*.spec.ts'],
    exclude: ['**/*.integration.test.ts', '**/*.e2e.test.ts', 'tests/e2e/browser/**', '**/node_modules/**', '**/.git/**']
  }
})
