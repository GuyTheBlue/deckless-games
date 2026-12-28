import { rmSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * Belt-and-braces cleanup for the browser E2E run: delete the dedicated
 * PocketBase data dir even if Playwright had to kill the stack launcher
 * before its own signal handler ran. (`scripts/e2e-stack.mjs` wipes the same
 * dir on start, so a leftover can never leak into the next run.)
 */
export default async function globalTeardown(): Promise<void> {
  try {
    rmSync(resolve(process.cwd(), 'tests/e2e/.tmp'), { recursive: true, force: true })
  }
  catch {
    // best effort
  }
}
