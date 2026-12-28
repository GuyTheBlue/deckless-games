#!/usr/bin/env node
/**
 * Clean up test data left behind by integration / e2e tests.
 *
 * Deletes every record created under the TEST- prefix scheme, children first:
 *
 *   game_results → game_sessions → deck_slots → decks
 *   questions → tags (children, then parents) → packs → users
 *
 * Then a belt-and-braces orphan sweep for child rows whose parent no longer
 * resolves (a game_result without its session, a deck_slot without its deck).
 *
 * Safe to run at any time — it only removes records whose names / emails /
 * slugs / external ids carry the TEST- prefix (or `test-` lowercase for
 * slugs, tag names and emails), plus dangling child rows.
 *
 * Usage:  pnpm db:clean-test-data   (or: node scripts/clean-test-data.mjs)
 * Env:    NUXT_PUBLIC_POCKETBASE_URL, NUXT_POCKETBASE_ADMIN_EMAIL,
 *         NUXT_POCKETBASE_ADMIN_PASSWORD  (defaults: local dev instance + admin@example.com / admin123)
 */
import PocketBase from 'pocketbase'

const PB_URL = (process.env.NUXT_PUBLIC_POCKETBASE_URL || 'http://127.0.0.1:8090').replace(/\/+$/, '')
const ADMIN_EMAIL = process.env.NUXT_POCKETBASE_ADMIN_EMAIL || 'admin@example.com'
const ADMIN_PASSWORD = process.env.NUXT_POCKETBASE_ADMIN_PASSWORD || 'admin123'

const PREFIX = 'TEST-'
const LOWER = PREFIX.toLowerCase()

function quote(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')
}

function orEquals(field, ids) {
  return ids.map(id => `${field} = "${quote(id)}"`).join(' || ')
}

async function main() {
  const pb = new PocketBase(PB_URL)
  pb.autoCancellation(false)

  try {
    await pb.collection('_superusers').authWithPassword(ADMIN_EMAIL, ADMIN_PASSWORD)
    console.log(`✓ Connected to PocketBase at ${PB_URL} as ${ADMIN_EMAIL}`)
  }
  catch (err) {
    console.error(`✗ Failed to authenticate against ${PB_URL}. Is PocketBase running and is the superuser set up?`)
    console.error(`  Run \`bash scripts/dev-pb-setup.sh\` (or set NUXT_POCKETBASE_ADMIN_EMAIL / NUXT_POCKETBASE_ADMIN_PASSWORD).`)
    console.error(`  Error: ${err instanceof Error ? err.message : err}`)
    process.exit(1)
  }

  let totalDeleted = 0

  async function list(collection, filter) {
    return pb.collection(collection).getFullList({ filter, requestKey: null }).catch(() => [])
  }

  async function remove(collection, filter, label) {
    const rows = await list(collection, filter)
    for (const row of rows) {
      await pb.collection(collection).delete(row.id).catch(() => {})
    }
    if (rows.length > 0) {
      console.log(`  ${label}: ${rows.length} deleted`)
      totalDeleted += rows.length
    }
    return rows.length
  }

  async function removeByIds(collection, ids, label) {
    if (ids.length === 0) return 0
    return remove(collection, orEquals('id', ids), label)
  }

  console.log(`\n🔍 Searching for "${PREFIX}" test data...`)

  // 1. Users owned by the suite prefix scheme (email lowercase, name uppercase).
  const users = await list('users', `email ~ "${quote(LOWER)}" || name ~ "${quote(PREFIX)}"`)
  const userIds = users.map(u => u.id)

  // 2. game_results → game_sessions (children of users / named with the prefix).
  const resultFilter = userIds.length
    ? `(deck_name ~ "${quote(PREFIX)}") || ${orEquals('owner', userIds)}`
    : `deck_name ~ "${quote(PREFIX)}"`
  await remove('game_results', resultFilter, 'Game results')

  const sessionFilter = userIds.length
    ? `(deck_name ~ "${quote(PREFIX)}") || ${orEquals('owner', userIds)}`
    : `deck_name ~ "${quote(PREFIX)}"`
  await remove('game_sessions', sessionFilter, 'Game sessions')

  // 3. deck_slots → decks.
  const deckFilter = userIds.length
    ? `name ~ "${quote(PREFIX)}" || slug ~ "${quote(LOWER)}" || ${orEquals('owner', userIds)}`
    : `name ~ "${quote(PREFIX)}" || slug ~ "${quote(LOWER)}"`
  const decks = await list('decks', deckFilter)
  const deckIds = decks.map(d => d.id)
  if (deckIds.length > 0) await remove('deck_slots', orEquals('deck', deckIds), 'Deck slots')
  await removeByIds('decks', deckIds, 'Decks')

  // 4. questions — by prefix fields or inside a test pack.
  const packs = await list('packs', `slug ~ "${quote(LOWER)}" || name ~ "${quote(PREFIX)}"`)
  const packIds = packs.map(p => p.id)
  const questionFilter = packIds.length > 0
    ? `external_id ~ "${quote(PREFIX)}" || question ~ "${quote(PREFIX)}" || answer ~ "${quote(PREFIX)}" || ${orEquals('pack', packIds)}`
    : `external_id ~ "${quote(PREFIX)}" || question ~ "${quote(PREFIX)}" || answer ~ "${quote(PREFIX)}"`
  await remove('questions', questionFilter, 'Questions')

  // 5. tags — child rows (parent = a test tag) before their parents.
  const tags = await list('tags', `name ~ "${quote(LOWER)}" || label ~ "${quote(PREFIX)}"`)
  const tagIds = tags.map(t => t.id)
  if (tagIds.length > 0) {
    await remove('tags', orEquals('parent', tagIds), 'Child tags')
    await removeByIds('tags', tagIds, 'Tags')
  }

  // 6. packs.
  await remove('packs', `slug ~ "${quote(LOWER)}" || name ~ "${quote(PREFIX)}"`, 'Packs')

  // 7. users last — everything that referenced them is gone.
  await removeByIds('users', userIds, 'Test users')

  // ── Orphan sweep: child rows whose parent no longer resolves ─────────────
  console.log('\n🔍 Sweeping orphaned child rows (FK no longer resolves)...')

  const liveIds = async (collection) => {
    const rows = await pb.collection(collection).getFullList({ fields: 'id', requestKey: null }).catch(() => [])
    return new Set(rows.map(r => r.id))
  }

  const sessionIds = await liveIds('game_sessions')
  const deckIdsLive = await liveIds('decks')
  let orphanResults = 0
  for (const row of await pb.collection('game_results').getFullList({ requestKey: null }).catch(() => [])) {
    if (row.session && !sessionIds.has(row.session)) {
      await pb.collection('game_results').delete(row.id).catch(() => {})
      orphanResults++
    }
  }
  if (orphanResults > 0) {
    console.log(`  Game results without a session: ${orphanResults} deleted`)
    totalDeleted += orphanResults
  }

  let orphanSlots = 0
  for (const row of await pb.collection('deck_slots').getFullList({ requestKey: null }).catch(() => [])) {
    if (row.deck && !deckIdsLive.has(row.deck)) {
      await pb.collection('deck_slots').delete(row.id).catch(() => {})
      orphanSlots++
    }
  }
  if (orphanSlots > 0) {
    console.log(`  Deck slots without a deck: ${orphanSlots} deleted`)
    totalDeleted += orphanSlots
  }

  console.log(`\n✅ Cleanup complete. Total records deleted: ${totalDeleted}`)
}

main().catch((err) => {
  console.error('Fatal error:', err)
  process.exit(1)
})
