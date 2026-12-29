#!/usr/bin/env node
/**
 * PocketBase importer for the deckless-games question banks (7-collection schema).
 *
 * What it does
 *   1. reads the question bank(s) in the data dir — data/<pack>-questions.json,
 *      one file = one pack (friends-questions.json -> pack `friends`)
 *   2. makes sure the pack exists in `packs` (an existing pack row is left as
 *      it is — its metadata is owned by the packs seed migration / admin UI;
 *      a missing one is created with a slug-derived name and content_type tv)
 *   3. makes sure every tag the bank needs exists in `tags` — the pack tag,
 *      season tags (season 3 -> friends-s3, parent friends), episode tags
 *      (friends-s3e7, category episode, parent = season), episode-name tags
 *      (the-one-with-the-thumb, category name), topic tags, difficulty tags
 *      and format tags — creating the missing ones. Episode and name tags are
 *      IDENTIFICATION tags: they exist for display/grouping, they are not
 *      filter categories (the filter vocabulary is pack, season, topic, genre,
 *      theme, difficulty, format)
 *   4. validates the whole bank up front (a multiple-choice question MUST have
 *      an options array with 4+ entries) and then upserts every question keyed
 *      on `external_id` with `pack` + `tags` as REAL relations
 *   5. with --clean, deletes every question of that pack first, then inserts
 *      the bank from scratch — the way Batman swaps in his own dataset
 *
 * Idempotent: a plain re-run PATCHes existing rows in place (matched on
 * external_id, the questions collection's unique key) and creates nothing
 * twice. Validation runs before any write, so a bad bank never deletes data.
 *
 * Content writes are superuser-only (the collections' API rules lock writes),
 * which is why this script signs in as a PocketBase superuser.
 *
 * Usage
 *   PB_URL=http://127.0.0.1:8090 \
 *   PB_SUPERUSER_EMAIL=admin@example.com \
 *   PB_SUPERUSER_PASSWORD=... \
 *   node scripts/pocketbase-import.mjs [--pack friends] [--clean] \
 *                                      [--data-dir data] [--dry-run]
 *
 *   --pack <slug>   only import that one bank (default: every *-questions.json)
 *   --clean         delete all questions of the pack being imported, then
 *                   re-insert from JSON and prune any episode / episode-name
 *                   tags left unreferenced (requires --pack so it can never
 *                   nuke every pack by accident)
 *   --dry-run       validate + log the plan, write nothing
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

/* -------------------------------------------------------------------- args */

const argv = process.argv.slice(2)

function flag(name) {
  return argv.includes(`--${name}`)
}

/** Accepts both `--pack friends` and `--pack=friends`. */
function opt(name, fallback) {
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === `--${name}`) {
      const next = argv[i + 1]
      return next && !next.startsWith('--') ? next : fallback
    }
    if (a.startsWith(`--${name}=`)) return a.slice(name.length + 3)
  }
  return fallback
}

const DRY = flag('dry-run')
const CLEAN = flag('clean')
const PACK_FILTER = String(opt('pack', '') || '').trim().toLowerCase()
const DATA_DIR = resolve(opt('data-dir', 'data'))
const BASE = (process.env.PB_URL || 'http://127.0.0.1:8090').replace(/\/$/, '')
const EMAIL = process.env.PB_SUPERUSER_EMAIL || ''
const PASSWORD = process.env.PB_SUPERUSER_PASSWORD || ''

if (CLEAN && !PACK_FILTER) {
  console.error('--clean needs --pack <slug> (e.g. --pack friends --clean) so it cannot wipe every pack at once.')
  process.exit(1)
}

/* ----------------------------------------------------------------- helpers */

const normalise = value => String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' ')
// Same rule as the parser's slugify() and the app's tagSlug(): diacritics are
// stripped (NFKD), apostrophes are removed, everything else non-alphanumeric
// becomes a hyphen ("Ross's" -> "rosss", "Panty Piñata" -> "panty-pinata").
// Episode-name tags are matched against this exact slug.
const slugify = value => normalise(value)
  .normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/['’]/g, '')
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '')
const titleCase = value => String(value).split(' ').map(w => (w ? w[0].toUpperCase() + w.slice(1) : w)).join(' ')
const sameSet = (a, b) => a.length === b.length && a.every(v => b.includes(v))

/** Positive whole number, or 0 (PocketBase's "unset" for an optional number). */
const positiveInt = (value) => {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : 0
}

const DIFFICULTY = new Set(['easy', 'medium', 'hard'])
const FORMAT = new Set(['open', 'multiple-choice'])
const SEASON_RE = /^season\s+(\d+)$/

/** Minimum options a multiple-choice question has to carry (mirrors pb_hooks/questions.pb.js). */
const MIN_OPTIONS = 4

let token = ''

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: token } : {})
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  })
  const text = await res.text()
  let json
  try { json = text ? JSON.parse(text) : {} } catch { json = { raw: text } }
  if (!res.ok) {
    throw new Error(`${method} ${path} -> ${res.status} ${JSON.stringify(json).slice(0, 600)}`)
  }
  return json
}

async function listAll(collection, { fields = '', filter = '' } = {}) {
  const out = []
  let page = 1
  for (;;) {
    const query = `perPage=500&page=${page}${fields ? `&fields=${fields}` : ''}${filter ? `&filter=${encodeURIComponent(filter)}` : ''}`
    const res = await api(`/api/collections/${collection}/records?${query}`)
    out.push(...res.items)
    if (res.items.length < 500 || out.length >= res.totalItems) return out
    page += 1
  }
}

const escapeFilter = value => String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')

/* ------------------------------------------------------------------- log in */

if (!EMAIL || !PASSWORD) {
  console.error('Set PB_SUPERUSER_EMAIL and PB_SUPERUSER_PASSWORD (PocketBase superuser credentials).')
  process.exit(1)
}

try {
  token = (await api('/api/collections/_superusers/auth-with-password', {
    method: 'POST',
    body: { identity: EMAIL, password: PASSWORD }
  })).token
} catch (err) {
  console.error(`Could not sign in as superuser at ${BASE}: ${err.message}`)
  process.exit(1)
}

/* ----------------------------------------------------------- bank discovery */

const collections = new Set((await api('/api/collections?perPage=200')).items.map(c => c.name))
for (const needed of ['packs', 'tags', 'questions']) {
  if (!collections.has(needed)) {
    console.error(`Collection '${needed}' is missing at ${BASE} — run: pocketbase migrate up`)
    process.exit(1)
  }
}

const bankFiles = readdirSync(DATA_DIR)
  .filter(f => /-questions\.json$/i.test(f))
  .filter(f => !PACK_FILTER || slugify(f.replace(/-questions\.json$/i, '')) === PACK_FILTER)
  .sort()

if (bankFiles.length === 0) {
  console.error(PACK_FILTER
    ? `No bank for pack '${PACK_FILTER}' (expected ${DATA_DIR}/${PACK_FILTER}-questions.json)`
    : `No *-questions.json files in ${DATA_DIR}`)
  process.exit(1)
}

/* --------------------------------------------------------- existing records */

const existingTags = new Map((await listAll('tags')).map(t => [t.name, t]))
const existingPacks = new Map((await listAll('packs')).map(p => [p.slug, p]))
const existingQuestions = new Map((await listAll('questions', { fields: 'id,external_id,pack' })).map(q => [q.external_id, q]))

const stats = {
  tagsCreated: 0,
  tagsDeleted: 0,
  packsCreated: 0,
  questionsCreated: 0,
  questionsUpdated: 0,
  questionsUnchanged: 0,
  questionsDeleted: 0
}

/* --------------------------------------------------------------------- tags */

/**
 * Find a tag by normalised name, or create it. Existing rows are never
 * rewritten — the seed / curator owns their labels and categories.
 */
async function ensureTag(name, fields = {}) {
  const key = normalise(name)
  const current = existingTags.get(key)
  if (current) return current
  const body = {
    name: key,
    label: fields.label || titleCase(key.replace(/-/g, ' ')),
    category: fields.category || 'topic'
  }
  if (fields.parent) body.parent = fields.parent
  if (DRY) {
    const dry = { id: `dry-${key}`, ...body }
    existingTags.set(key, dry)
    return dry
  }
  const created = await api('/api/collections/tags/records', { method: 'POST', body })
  existingTags.set(key, created)
  stats.tagsCreated += 1
  return created
}

/* --------------------------------------------------------- bank validation */

/**
 * Validates one bank and maps every question to the shape the importer writes.
 * Pure: no network. Collects every problem and throws once, so a broken bank
 * stops before any write (or --clean delete).
 */
function prepareBank(slug, questions) {
  const problems = []
  const rows = []

  for (const [index, q] of questions.entries()) {
    const where = q && q.id ? String(q.id) : `#${index + 1}`
    const question = String(q?.question ?? '').trim()
    const answer = String(q?.answer ?? '').trim()
    const type = FORMAT.has(q?.type) ? q.type : null
    const difficulty = DIFFICULTY.has(q?.difficulty) ? q.difficulty : 'medium'

    if (!q?.id) problems.push(`${where}: missing id (external_id is the upsert key)`)
    if (!question) problems.push(`${where}: empty question`)
    if (!answer) problems.push(`${where}: empty answer`)
    if (!type) problems.push(`${where}: type must be one of ${[...FORMAT].join(' | ')} (got ${JSON.stringify(q?.type)})`)

    let options = null
    if (type === 'multiple-choice') {
      options = Array.isArray(q.options) ? q.options.map(o => String(o ?? '').trim()).filter(Boolean) : []
      if (options.length < MIN_OPTIONS) {
        problems.push(`${where}: multiple-choice needs at least ${MIN_OPTIONS} options (got ${options.length})`)
      }
    }

    rows.push({
      external_id: String(q?.id ?? '').trim(),
      question,
      answer,
      type,
      difficulty,
      options,
      season_number: positiveInt(q?.season_number),
      episode_number: positiveInt(q?.episode_number),
      episode_name: String(q?.episode_name ?? '').trim(),
      rawTags: Array.isArray(q?.tags) ? q.tags : []
    })
  }

  if (problems.length > 0) {
    const shown = problems.slice(0, 25)
    const err = new Error(`bank '${slug}' failed validation (${problems.length} problem${problems.length === 1 ? '' : 's'}):\n  - ${shown.join('\n  - ')}${problems.length > shown.length ? `\n  ... and ${problems.length - shown.length} more` : ''}`)
    err.problems = problems
    throw err
  }

  return rows
}

/* ------------------------------------------------------------ tag resolving */

/** Pack-scoped episode tag name: friends-s3e7. */
const episodeTagName = (packSlug, season, episode) => `${packSlug}-s${season}e${episode}`

/**
 * Turns one question's rendered tags + difficulty + format into tag ids.
 *
 * Episode (`friends-s1e1`) and episode-name (`the-pilot`) tags are written as
 * real tags in their own categories — identification tags the UI can display
 * and group by — even though the filter picker never offers those categories.
 * They are derived from the question's display coordinates (season_number,
 * episode_number, episode_name) so they exist whether or not the bank's raw
 * tag list names them; raw tags matching the same names resolve to the same
 * rows (ensureTag is keyed on the normalised name).
 */
async function resolveTagIds(row, packTag, packSlug) {
  const tagIds = new Set([packTag.id])

  const difficultyTag = await ensureTag(row.difficulty, {
    label: titleCase(row.difficulty),
    category: 'difficulty'
  })
  tagIds.add(difficultyTag.id)

  const formatTag = await ensureTag(row.type, {
    label: row.type === 'open' ? 'Open' : 'Multiple choice',
    category: 'format'
  })
  tagIds.add(formatTag.id)

  // 1. episode + name tags straight off the display coordinates
  let seasonTag = null
  if (row.season_number > 0) {
    seasonTag = await ensureTag(`${packSlug}-s${row.season_number}`, {
      label: `Season ${row.season_number}`,
      category: 'season',
      parent: packTag.id
    })
    tagIds.add(seasonTag.id)
  }
  if (seasonTag && row.episode_number > 0) {
    const episodeTag = await ensureTag(episodeTagName(packSlug, row.season_number, row.episode_number), {
      label: `Season ${row.season_number} Episode ${row.episode_number}`,
      category: 'episode',
      parent: seasonTag.id
    })
    tagIds.add(episodeTag.id)
  }
  const episodeNameSlug = row.episode_name ? slugify(row.episode_name) : ''
  const episodeNameTag = episodeNameSlug
    ? await ensureTag(episodeNameSlug, { label: row.episode_name, category: 'name' })
    : null
  if (episodeNameTag) tagIds.add(episodeNameTag.id)

  // 2. everything else the bank's tag list names
  for (const raw of row.rawTags) {
    const name = normalise(raw)
    if (!name) continue
    if (name === packSlug) continue // the pack tag is already first
    if (DIFFICULTY.has(name) || FORMAT.has(name)) continue // covered above
    if (episodeNameTag && name === episodeNameSlug) continue // covered above

    // "season 3" inside a bank file -> friends-s3
    const seasonMatch = SEASON_RE.exec(name)
    if (seasonMatch) {
      const n = seasonMatch[1]
      const tag = await ensureTag(`${packSlug}-s${n}`, {
        label: `Season ${n}`,
        category: 'season',
        parent: packTag.id
      })
      tagIds.add(tag.id)
      continue
    }

    // already in pack-scoped form: friends-s3 / friends-s1e5
    const scoped = new RegExp(`^${packSlug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-s(\\d+)(?:e(\\d+))?$`).exec(name)
    if (scoped) {
      const [, s, e] = scoped
      const seasonTag = await ensureTag(`${packSlug}-s${s}`, {
        label: `Season ${s}`,
        category: 'season',
        parent: packTag.id
      })
      tagIds.add(seasonTag.id)
      if (e) {
        const tag = await ensureTag(episodeTagName(packSlug, s, e), {
          label: `Season ${s} Episode ${e}`,
          category: 'episode',
          parent: seasonTag.id
        })
        tagIds.add(tag.id)
      }
      continue
    }

    // anything else is a topic tag; an existing row keeps its own category
    const tag = await ensureTag(name, { label: titleCase(name), category: 'topic' })
    tagIds.add(tag.id)
  }

  // the pack tag always leads, so the relation reads pack-first
  return [packTag.id, ...[...tagIds].filter(id => id && id !== packTag.id)]
}

/**
 * Clean re-import housekeeping: prune episode (`friends-s1e5`) and episode-name
 * (`the-pilot`) tags of this pack that no question references any more — an
 * episode dropped from the bank should not leave its tags behind. Tags that
 * are still attached to a question are kept.
 */
async function cleanupObsoleteTags(packSlug, rows) {
  const episodeTagRe = new RegExp(`^${packSlug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-s\\d+e\\d+$`)
  // Every episode-name slug of this bank (both the raw title and an
  // apostrophe-stripped variant go through the same slugify()).
  const episodeNameSlugs = new Set()
  for (const row of rows) {
    for (const variant of [row.episode_name, String(row.episode_name ?? '').replace(/['’]/g, '')]) {
      const slug = slugify(variant)
      if (slug) episodeNameSlugs.add(slug)
    }
  }

  const obsolete = [...existingTags.values()].filter((tag) => {
    const name = normalise(tag.name)
    if (!name) return false
    if (tag.category === 'episode' && name.startsWith(`${packSlug}-s`)) return true
    if (episodeTagRe.test(name)) return true
    return episodeNameSlugs.has(name) && !['pack', 'season', 'difficulty', 'format'].includes(tag.category)
  })

  for (const tag of obsolete) {
    const query = `perPage=1&filter=${encodeURIComponent(`tags ~ "${escapeFilter(tag.id)}"`)}`
    const used = await api(`/api/collections/questions/records?${query}`)
    if (used.totalItems > 0) continue
    await api(`/api/collections/tags/records/${tag.id}`, { method: 'DELETE' })
    existingTags.delete(tag.name)
    existingTags.delete(normalise(tag.name))
    stats.tagsDeleted += 1
  }
  if (stats.tagsDeleted > 0) {
    console.log(`  clean: removed ${stats.tagsDeleted} obsolete episode/name tag${stats.tagsDeleted === 1 ? '' : 's'}`)
  }
}

/* ------------------------------------------------------------------ per bank */

async function importBank(file) {
  const slug = slugify(file.replace(/-questions\.json$/i, ''))
  const bank = JSON.parse(readFileSync(join(DATA_DIR, file), 'utf8'))
  const questions = Array.isArray(bank) ? bank : (bank.questions || [])

  // validation first — nothing is written or deleted for a broken bank
  const rows = prepareBank(slug, questions)

  // 1. pack row — metadata (name / year / description) belongs to the packs
  //    seed migration or the admin UI; a brand-new bank only gets a minimal row
  let pack = existingPacks.get(slug)
  if (!pack) {
    const packBody = {
      name: titleCase(slug.replace(/-/g, ' ')),
      slug,
      content_type: 'tv',
      description: ''
    }
    if (DRY) {
      pack = { id: `dry-pack-${slug}`, ...packBody }
    } else {
      pack = await api('/api/collections/packs/records', { method: 'POST', body: packBody })
      stats.packsCreated += 1
    }
    existingPacks.set(slug, pack)
  }

  // 2. the pack's own tag (category pack)
  const packTag = await ensureTag(slug, {
    label: pack.name || titleCase(slug.replace(/-/g, ' ')),
    category: 'pack'
  })

  // 3. --clean: drop every question of this pack before re-inserting
  if (CLEAN && !DRY) {
    const doomed = await listAll('questions', { fields: 'id', filter: `pack = "${escapeFilter(pack.id)}"` })
    for (const row of doomed) {
      await api(`/api/collections/questions/records/${row.id}`, { method: 'DELETE' })
      stats.questionsDeleted += 1
    }
    // anything just deleted is no longer an upsert target
    for (const [key, value] of existingQuestions) {
      if (value.pack === pack.id) existingQuestions.delete(key)
    }
    console.log(`  clean: deleted ${doomed.length} question${doomed.length === 1 ? '' : 's'} of pack '${slug}'`)
  } else if (CLEAN && DRY) {
    console.log(`  clean: would delete every question of pack '${slug}'`)
  }

  // 4. questions
  for (const row of rows) {
    const body = {
      external_id: row.external_id,
      question: row.question,
      answer: row.answer,
      type: row.type,
      options: row.options,
      pack: pack.id,
      season_number: row.season_number,
      episode_number: row.episode_number,
      episode_name: row.episode_name,
      tags: DRY ? [packTag.id] : await resolveTagIds(row, packTag, slug)
    }

    if (DRY) continue

    const existing = existingQuestions.get(row.external_id)
    if (!existing) {
      const created = await api('/api/collections/questions/records', { method: 'POST', body })
      existingQuestions.set(row.external_id, created)
      stats.questionsCreated += 1
      continue
    }

    // skip the PATCH when the row already holds exactly what we would write
    const current = await api(`/api/collections/questions/records/${existing.id}`)
    const unchanged = current.question === body.question
      && current.answer === body.answer
      && current.type === body.type
      && current.pack === body.pack
      && JSON.stringify(current.options ?? null) === JSON.stringify(body.options)
      && sameSet(current.tags || [], body.tags)
      && (current.season_number ?? 0) === body.season_number
      && (current.episode_number ?? 0) === body.episode_number
      && (current.episode_name ?? '') === body.episode_name

    if (unchanged) {
      stats.questionsUnchanged += 1
      continue
    }

    await api(`/api/collections/questions/records/${existing.id}`, { method: 'PATCH', body })
    stats.questionsUpdated += 1
  }

  // 5. prune the obsolete episode / episode-name tags a clean import replaced
  if (CLEAN && !DRY) await cleanupObsoleteTags(slug, rows)

  return { slug, count: rows.length }
}

/* -------------------------------------------------------------------- run it */

console.log(`PocketBase: ${BASE}${DRY ? ' (dry run)' : ''}`)
if (CLEAN) console.log('mode: CLEAN — questions of the target pack are deleted before import')

for (const file of bankFiles) {
  try {
    const { slug, count } = await importBank(file)
    console.log(`  bank ${file} -> pack '${slug}' (${count} question${count === 1 ? '' : 's'})`)
  } catch (err) {
    // a bad bank must read like an operator error, not a stack trace
    console.error(`\n${err.message}`)
    process.exit(1)
  }
}

if (DRY) {
  console.log('would create/update:', JSON.stringify(stats))
  console.log('dry run — nothing written')
  process.exit(0)
}

const [questionTotal, tagTotal, packTotal] = await Promise.all([
  api('/api/collections/questions/records?perPage=1').then(r => r.totalItems),
  api('/api/collections/tags/records?perPage=1').then(r => r.totalItems),
  api('/api/collections/packs/records?perPage=1').then(r => r.totalItems)
])

console.log('created:', JSON.stringify(stats))
console.log(`in DB now: questions ${questionTotal} · tags ${tagTotal} · packs ${packTotal}`)
