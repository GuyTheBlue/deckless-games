import { defineVitestConfig } from '@nuxt/test-utils/config'

/**
 * Integration tier — runs the real server stores + route handlers against a
 * REAL PocketBase instance (never mocked). Ported from tappdraw.
 *
 * `fileParallelism: false`: every suite shares ONE PocketBase (see
 * vitest.integration.global-setup.ts) and each suite seeds fixtures under its
 * own `TEST-<SUITE>-` prefix and tears down with `cleanTestRecordsByPrefix`,
 * which matches with PocketBase's `~` operator (CONTAINS). Serialising files
 * removes cross-suite races on shared collections. Keep every suite's prefix
 * unique and non-overlapping anyway.
 */
export default defineVitestConfig({
  test: {
    environment: 'node',
    globals: true,
    fileParallelism: false,
    include: ['**/*.integration.test.ts'],
    exclude: ['**/node_modules/**', '**/.git/**', '**/.nuxt/**', '**/.output/**'],
    setupFiles: ['./vitest.integration.setup.ts'],
    globalSetup: ['./vitest.integration.global-setup.ts'],
    testTimeout: 30000,
    hookTimeout: 60000
  }
})
