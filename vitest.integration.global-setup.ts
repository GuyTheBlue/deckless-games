import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { resolve } from 'node:path'

/**
 * Starts PocketBase ONCE for the whole integration run (before any test file)
 * and tears it down once after — the same shape as tappdraw's integration
 * global setup.
 *
 * - If PocketBase is already answering on PB_URL (the dev stack), it is left
 *   alone (nothing is spawned, nothing is killed).
 * - Otherwise the repo binary is started with the same flags as the dev stack:
 *   migrations + hooks + the repo's pb_data dir.
 * - The dev superuser (admin@example.com / admin123 by default, the same
 *   credentials `scripts/dev-pb-setup.sh` writes) is upserted BEFORE the spawn
 *   when we own the process, so a fresh checkout can run the integration suite
 *   with zero manual steps.
 */
const PB_URL = (process.env.NUXT_PUBLIC_POCKETBASE_URL || 'http://127.0.0.1:8090').replace(/\/+$/, '')
const ADMIN_EMAIL = process.env.NUXT_POCKETBASE_ADMIN_EMAIL || 'admin@example.com'
const ADMIN_PASSWORD = process.env.NUXT_POCKETBASE_ADMIN_PASSWORD || 'admin123'

const ROOT = process.cwd()
const PB_BIN = resolve(ROOT, 'pocketbase/pocketbase')
const PB_DATA = resolve(ROOT, 'pocketbase/pb_data')
const PB_MIGRATIONS = resolve(ROOT, 'pocketbase/pb_migrations')
const PB_HOOKS = resolve(ROOT, 'pocketbase/pb_hooks')

async function healthOk(): Promise<boolean> {
  try {
    const res = await fetch(`${PB_URL}/api/health`)
    return res.ok
  }
  catch {
    return false
  }
}

async function waitForPB(timeoutMs = 30000): Promise<void> {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    if (await healthOk()) return
    await new Promise(r => setTimeout(r, 400))
  }
  throw new Error(`PocketBase did not start within ${timeoutMs}ms at ${PB_URL}`)
}

async function adminAuthOk(): Promise<boolean> {
  try {
    const res = await fetch(`${PB_URL}/api/collections/_superusers/auth-with-password`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ identity: ADMIN_EMAIL, password: ADMIN_PASSWORD })
    })
    return res.ok
  }
  catch {
    return false
  }
}

export default async function globalSetup(): Promise<() => Promise<void>> {
  // Reuse a running instance (dev stack) untouched.
  if (await healthOk()) {
    if (!await adminAuthOk()) {
      throw new Error(
        `PocketBase is running at ${PB_URL} but the superuser ${ADMIN_EMAIL} was rejected. `
        + `Run \`bash scripts/dev-pb-setup.sh\` (or set NUXT_POCKETBASE_ADMIN_EMAIL / NUXT_POCKETBASE_ADMIN_PASSWORD) and re-run.`
      )
    }
    return async () => {}
  }

  const parsed = new URL(PB_URL)
  const local = parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost'
  if (!local) {
    throw new Error(`No PocketBase answering at ${PB_URL} and it is not a local URL — start it first.`)
  }

  // Make sure the superuser exists before we start serving (upsert opens pb_data directly).
  const upsert = spawnSync(PB_BIN, ['superuser', 'upsert', ADMIN_EMAIL, ADMIN_PASSWORD, `--dir=${PB_DATA}`], {
    stdio: 'ignore'
  })
  if (upsert.status !== 0) {
    console.warn(`[integration] superuser upsert exited ${upsert.status} — assuming the superuser already exists`)
  }

  let pb: ChildProcess | null = spawn(PB_BIN, [
    'serve',
    `--dir=${PB_DATA}`,
    `--http=${parsed.hostname}:${parsed.port || '8090'}`,
    `--migrationsDir=${PB_MIGRATIONS}`,
    `--hooksDir=${PB_HOOKS}`
  ], { stdio: ['ignore', 'pipe', 'pipe'] })

  pb.stdout?.on('data', (d: Buffer) => process.stdout.write(`[pb] ${d.toString()}`))
  pb.stderr?.on('data', (d: Buffer) => process.stderr.write(`[pb] ${d.toString()}`))

  await waitForPB()

  if (!await adminAuthOk()) {
    if (pb) pb.kill('SIGTERM')
    throw new Error(`PocketBase started at ${PB_URL} but superuser ${ADMIN_EMAIL} auth failed.`)
  }

  return async () => {
    if (pb) {
      pb.kill('SIGTERM')
      await new Promise(r => setTimeout(r, 500))
      pb = null
    }
  }
}
