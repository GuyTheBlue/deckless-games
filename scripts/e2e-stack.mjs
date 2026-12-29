#!/usr/bin/env node
/**
 * Dedicated E2E stack launcher (kanban:t_44072903@deckless-games).
 *
 * Starts everything a browser E2E run needs, isolated from dev data:
 *
 *   1. a FRESH PocketBase data dir  (tests/e2e/.tmp/pb_data — wiped on every start)
 *   2. the superuser upserted        (admin@example.com / admin123 by default)
 *   3. migrations + hooks applied   (schema, packs, tags, 7 system decks)
 *   4. the question banks imported from data/*-questions.json
 *      (Friends 1180 + Big Bang Theory 1395 = 2575 questions)
 *   5. a Nuxt dev server pointed at THAT PocketBase (NOT the dev instance)
 *   6. teardown — kill both, delete the temp data dir (clean after every run)
 *
 * Env:
 *   E2E_PB_PORT     (default 8190)  — dedicated PocketBase port
 *   E2E_PORT        (default 3100)  — Nuxt dev port (Playwright baseURL)
 *   E2E_PB_EMAIL / E2E_PB_PASSWORD  (default admin@example.com / admin123)
 *   E2E_NUXT_MODE   'dev' (default) or 'build' (pnpm build + node .output/server)
 *
 * Playwright's webServer starts this script and waits for the app URL to
 * answer 200 before running the specs.
 */
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'

const ROOT = process.cwd()
const PB_PORT = Number(process.env.E2E_PB_PORT || 8190)
const APP_PORT = Number(process.env.E2E_PORT || 3100)
const PB_EMAIL = process.env.E2E_PB_EMAIL || 'admin@example.com'
const PB_PASSWORD = process.env.E2E_PB_PASSWORD || 'admin123'
const NUXT_MODE = process.env.E2E_NUXT_MODE || 'dev'

const PB_URL = `http://127.0.0.1:${PB_PORT}`
const APP_URL = `http://127.0.0.1:${APP_PORT}`

const PB_BIN = resolve(ROOT, 'pocketbase/pocketbase')
const PB_DATA = resolve(ROOT, 'tests/e2e/.tmp/pb_data')
const PB_MIGRATIONS = resolve(ROOT, 'pocketbase/pb_migrations')
const PB_HOOKS = resolve(ROOT, 'pocketbase/pb_hooks')

const children = []
let cleaning = false

function log(...parts) {
  console.log(`[e2e-stack] ${parts.join(' ')}`)
}

function runSync(cmd, args, env = {}) {
  const result = spawnSync(cmd, args, {
    cwd: ROOT,
    env: { ...process.env, ...env },
    encoding: 'utf-8'
  })
  if (result.status !== 0) {
    console.error(`[e2e-stack] command failed: ${cmd} ${args.join(' ')}`)
    if (result.stdout) console.error(result.stdout)
    if (result.stderr) console.error(result.stderr)
    throw new Error(`Command failed: ${cmd} ${args.join(' ')}`)
  }
  return result
}

async function waitFor(url, timeoutMs, label) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(4000) })
      if (res.status < 500) return
    }
    catch {
      // not up yet
    }
    await new Promise(r => setTimeout(r, 400))
  }
  throw new Error(`${label} did not answer at ${url} within ${timeoutMs}ms`)
}

function cleanup(code = 0) {
  if (cleaning) return
  cleaning = true
  for (const child of children) {
    try {
      if (!child.killed) child.kill('SIGTERM')
    }
    catch {
      // already gone
    }
  }
  // Drop the temp data dir straight away — the next run makes a fresh one.
  try {
    rmSync(resolve(ROOT, 'tests/e2e/.tmp'), { recursive: true, force: true })
  }
  catch {
    // best effort
  }
  // Give the dev server a moment to exit, then hard-kill.
  setTimeout(() => {
    for (const child of children) {
      try {
        if (!child.killed) child.kill('SIGKILL')
      }
      catch {
        // already gone
      }
    }
    process.exit(code)
  }, 600)
}

process.on('exit', () => {
  try {
    rmSync(resolve(ROOT, 'tests/e2e/.tmp'), { recursive: true, force: true })
  }
  catch {
    // best effort
  }
})

process.on('SIGTERM', () => cleanup(0))
process.on('SIGINT', () => cleanup(0))
process.on('SIGHUP', () => cleanup(0))

function spawnChild(label, cmd, args, env) {
  const child = spawn(cmd, args, {
    cwd: ROOT,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe']
  })
  child.stdout.on('data', (chunk) => process.stdout.write(`[${label}] ${chunk}`))
  child.stderr.on('data', (chunk) => process.stderr.write(`[${label}] ${chunk}`))
  children.push(child)
  return child
}

async function main() {
  if (!existsSync(PB_BIN)) {
    throw new Error(`PocketBase binary missing at ${PB_BIN}`)
  }

  // 1. Fresh data dir, fresh superuser.
  rmSync(resolve(ROOT, 'tests/e2e/.tmp'), { recursive: true, force: true })
  mkdirSync(PB_DATA, { recursive: true })

  runSync(PB_BIN, ['superuser', 'upsert', PB_EMAIL, PB_PASSWORD, `--dir=${PB_DATA}`])
  log(`superuser ${PB_EMAIL} upserted`)

  // 2. PocketBase on the dedicated port.
  spawnChild('pb', PB_BIN, [
    'serve',
    `--dir=${PB_DATA}`,
    `--http=127.0.0.1:${PB_PORT}`,
    `--migrationsDir=${PB_MIGRATIONS}`,
    `--hooksDir=${PB_HOOKS}`
  ], {})
  await waitFor(`${PB_URL}/api/health`, 30000, 'PocketBase')
  log(`PocketBase ready on ${PB_URL}`)

  // 3. Import the question banks (packs/tags/system decks come from migrations).
  const imported = runSync(process.execPath, [
    'scripts/pocketbase-import.mjs'
  ], {
    PB_URL,
    PB_SUPERUSER_EMAIL: PB_EMAIL,
    PB_SUPERUSER_PASSWORD: PB_PASSWORD
  })
  log('question bank imported')
  if (imported.stdout) {
    const tail = imported.stdout.trim().split('\n').slice(-3).join(' | ')
    log(tail)
  }

  // 4. Nuxt against the test PocketBase.
  const nuxtEnv = {
    NUXT_PUBLIC_POCKETBASE_URL: PB_URL,
    NUXT_PUBLIC_SITE_URL: APP_URL,
    NUXT_POCKETBASE_ADMIN_EMAIL: PB_EMAIL,
    NUXT_POCKETBASE_ADMIN_PASSWORD: PB_PASSWORD,
    PORT: String(APP_PORT),
    HOST: '127.0.0.1',
    NUXT_TELEMETRY_DISABLED: '1'
  }

  if (NUXT_MODE === 'build') {
    log('building Nuxt (nuxt build)…')
    runSync('pnpm', ['exec', 'nuxt', 'build'], nuxtEnv)
    spawnChild('nuxt', process.execPath, [
      resolve(ROOT, '.output/server/index.mjs')
    ], nuxtEnv)
  }
  else {
    spawnChild('nuxt', 'pnpm', [
      'exec', 'nuxt', 'dev', '--port', String(APP_PORT), '--host', '127.0.0.1'
    ], nuxtEnv)
  }

  await waitFor(`${APP_URL}/`, 180000, 'Nuxt app')
  // Warm the dev compiler for the pages the specs hit first.
  try { await fetch(`${APP_URL}/login`, { signal: AbortSignal.timeout(20000) }) } catch { /* warm-up */ }
  try { await fetch(`${APP_URL}/register`, { signal: AbortSignal.timeout(20000) }) } catch { /* warm-up */ }
  log(`app ready on ${APP_URL} (mode=${NUXT_MODE}, PB=${PB_URL})`)
}

main().catch((err) => {
  console.error(`[e2e-stack] FATAL: ${err instanceof Error ? err.message : String(err)}`)
  cleanup(1)
})
