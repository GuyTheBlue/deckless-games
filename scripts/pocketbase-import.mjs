#!/usr/bin/env node
/**
 * PocketBase importer for the guy-games question banks.
 *
 * What it does
 *   1. reads every data/*-questions.json bank (one file = one series/title)
 *   2. creates the tag rows the bank needs — series, seasons, difficulty,
 *      format, topic/genre/theme — one row per filterable value
 *   3. creates the title row (and its seasons, and episodes when a bank's
 *      metadata lists them) and wires the title's filter_tag / genres / themes
 *   4. upserts every question keyed on external_id, with `tags` as a REAL
 *      many-to-many relation (never a JSON array)
 *   5. seeds the shipped system decks and their deck_slots rows
 *
 * It is idempotent: re-running updates existing rows in place (keyed by
 * external_id / name / slug) and creates nothing twice.
 *
 * Usage
 *   PB_URL=http://127.0.0.1:8090 \
 *   PB_SUPERUSER_EMAIL=admin@example.com \
 *   PB_SUPERUSER_PASSWORD=... \
 *   node scripts/pocketbase-import.mjs [--data-dir data] [--dry-run]
 *
 * Content writes are superuser-only (the collections' API rules lock writes),
 * which is why this script signs in as a PocketBase superuser.
 *
 * Optional bank metadata: data/titles.json
 *   {
 *     "friends": { "name": "Friends", "content_type": "tv", "year": 1994,
 *                  "description": "...", "genres": ["sitcom"],
 *                  "themes": [], "episodes": [{"season": 1, "number": 5, "name": "..."}] }
 *   }
 * Without the file a bank is treated as a TV title named after its file slug.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const args = process.argv.slice(2)
const flag = name => args.includes(`--${name}`)
const opt = (name, fallback) => {
  const hit = args.find(a => a.startsWith(`--${name}=`))
  return hit ? hit.slice(name.length + 3) : fallback
}

const DRY = flag('dry-run')
const DATA_DIR = resolve(opt('data-dir', 'data'))
const BASE = (process.env.PB_URL || 'http://127.0.0.1:8090').replace(/\/$/, '')
const EMAIL = process.env.PB_SUPERUSER_EMAIL || ''
const PASSWORD = process.env.PB_SUPERUSER_PASSWORD || ''

/* ------------------------------------------------------------------ helpers */

const normaliseTag = value => String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' ')
const slugify = value => normaliseTag(value).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
const titleCase = value => String(value).split(' ').map(w => w ? w[0].toUpperCase() + w.slice(1) : w).join(' ')

const DIFFICULTY = new Set(['easy', 'medium', 'hard'])
const FORMAT = new Set(['open', 'multiple-choice'])
const SEASON_RE = /^season\s+(\d+)$/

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
    throw new Error(`${method} ${path} -> ${res.status} ${JSON.stringify(json).slice(0, 400)}`)
  }
  return json
}

async function listAll(collection, fields = '') {
  const out = []
  let page = 1
  for (;;) {
    const query = `perPage=500&page=${page}${fields ? `&fields=${fields}` : ''}`
    const res = await api(`/api/collections/${collection}/records?${query}`)
    out.push(...res.items)
    if (res.items.length < 500 || out.length >= res.totalItems) return out
    page += 1
  }
}

/* ------------------------------------------------------------------- log in */

if (!EMAIL || !PASSWORD) {
  console.error('Set PB_SUPERUSER_EMAIL and PB_SUPERUSER_PASSWORD (PocketBase superuser credentials).')
  process.exit(1)
}
token = (await api('/api/collections/_superusers/auth-with-password', {
  method: 'POST',
  body: { identity: EMAIL, password: PASSWORD }
})).token

/* ----------------------------------------------------------- bank discovery */

const bankFiles = readdirSync(DATA_DIR)
  .filter(f => /-questions\.json$/i.test(f))
  .sort()

if (bankFiles.length === 0) {
  console.error(`No *-questions.json files in ${DATA_DIR}`)
  process.exit(1)
}

let titlesMeta = {}
try {
  titlesMeta = JSON.parse(readFileSync(join(DATA_DIR, 'titles.json'), 'utf8'))
} catch { /* optional */ }

/* --------------------------------------------------------- existing records */

const existingTags = new Map((await listAll('tags')).map(t => [t.name, t]))
const existingTitles = new Map((await listAll('titles')).map(t => [t.slug, t]))
const existingSeasons = new Map((await listAll('seasons')).map(s => [`${s.title}:${s.number}`, s]))
const existingEpisodes = new Map((await listAll('episodes')).map(e => [`${e.season}:${e.number}`, e]))
const existingQuestions = new Map((await listAll('questions', 'id,external_id')).map(q => [q.external_id, q]))
const existingDecks = new Map((await listAll('decks')).map(d => [d.slug, d]))

const stats = { tags: 0, titles: 0, seasons: 0, episodes: 0, questionsCreated: 0, questionsUpdated: 0, decks: 0, slots: 0 }

/* --------------------------------------------------------------------- tags */

async function ensureTag(name, fields) {
  const key = normaliseTag(name)
  const current = existingTags.get(key)
  if (current && !DRY) {
    const patch = {}
    for (const [k, v] of Object.entries(fields)) {
      if (v !== undefined && v !== null && String(current[k] ?? '') !== String(v)) patch[k] = v
    }
    if (Object.keys(patch).length > 0) {
      const saved = await api(`/api/collections/tags/records/${current.id}`, { method: 'PATCH', body: patch })
      existingTags.set(key, saved)
    }
    return existingTags.get(key)
  }
  if (DRY) {
    return { id: `dry-${key}`, name: key, label: fields.label, category: fields.category }
  }
  const created = await api('/api/collections/tags/records', { method: 'POST', body: { name: key, ...fields } })
  existingTags.set(key, created)
  stats.tags += 1
  return created
}

const difficultyTagIds = new Map()
const formatTagIds = new Map()

/* ------------------------------------------------------------------ per bank */

async function importBank(file) {
  const series = slugify(file.replace(/-questions\.json$/i, ''))
  const meta = titlesMeta[series] || {}
  const bank = JSON.parse(readFileSync(join(DATA_DIR, file), 'utf8'))
  const questions = Array.isArray(bank) ? bank : (bank.questions || [])
  const contentType = meta.content_type || 'tv'

  // 1. series tag + title row
  const seriesTag = await ensureTag(series, {
    label: meta.name || titleCase(series.replace(/-/g, ' ')),
    category: 'series',
    content_type: contentType
  })

  const genreNames = (meta.genres || []).map(normaliseTag)
  const themeNames = (meta.themes || []).map(normaliseTag)
  const scope = new Map([
    ...genreNames.map(n => [n, 'genre']),
    ...themeNames.map(n => [n, 'theme'])
  ])

  const genreTags = []
  for (const n of genreNames) genreTags.push(await ensureTag(n, { label: titleCase(n), category: 'genre', content_type: 'any' }))
  const themeTags = []
  for (const n of themeNames) themeTags.push(await ensureTag(n, { label: titleCase(n), category: 'theme', content_type: 'any' }))

  const titleBody = {
    name: meta.name || titleCase(series.replace(/-/g, ' ')),
    slug: series,
    content_type: contentType,
    description: meta.description || '',
    filter_tag: seriesTag.id,
    genres: genreTags.map(t => t.id),
    themes: themeTags.map(t => t.id)
  }
  if (meta.year) titleBody.year = meta.year

  let title = existingTitles.get(series)
  if (DRY) {
    title = { id: `dry-title-${series}`, ...titleBody }
  } else if (!title) {
    title = await api('/api/collections/titles/records', { method: 'POST', body: titleBody })
    existingTitles.set(series, title)
    stats.titles += 1
  } else {
    title = await api(`/api/collections/titles/records/${title.id}`, { method: 'PATCH', body: titleBody })
    existingTitles.set(series, title)
  }

  // 2. seasons + episodes declared by the bank metadata
  const seasonIds = new Map() // number -> season record
  const seasonTagIds = new Map()

  async function ensureSeason(number) {
    if (seasonIds.has(number)) return seasonIds.get(number)
    const tag = await ensureTag(`${series}-season-${number}`, {
      label: `Season ${number}`,
      category: 'season',
      content_type: contentType,
      parent: seriesTag.id
    })
    const key = `${title.id}:${number}`
    let season = existingSeasons.get(key)
    const body = { title: title.id, number, filter_tag: tag.id }
    if (DRY) season = { id: `dry-season-${series}-${number}`, ...body }
    else if (!season) {
      season = await api('/api/collections/seasons/records', { method: 'POST', body })
      stats.seasons += 1
    }
    existingSeasons.set(key, season)
    seasonIds.set(number, season)
    seasonTagIds.set(number, tag.id)
    return season
  }

  const episodeIds = new Map() // `${season}:${number}` -> episode record
  const episodeTagIds = new Map()
  for (const ep of meta.episodes || []) {
    const season = await ensureSeason(Number(ep.season))
    const number = Number(ep.number)
    const tagName = `${series}-s${String(ep.season).padStart(2, '0')}e${String(number).padStart(2, '0')}`
    const tag = await ensureTag(tagName, {
      label: ep.name,
      category: 'episode',
      content_type: contentType,
      parent: seasonTagIds.get(Number(ep.season))
    })
    const key = `${season.id}:${number}`
    let row = existingEpisodes.get(key)
    const body = { title: title.id, season: season.id, number, name: ep.name, filter_tag: tag.id }
    if (DRY) row = { id: `dry-episode-${tagName}`, ...body }
    else if (!row) {
      row = await api('/api/collections/episodes/records', { method: 'POST', body })
      stats.episodes += 1
    }
    existingEpisodes.set(key, row)
    episodeIds.set(`${Number(ep.season)}:${number}`, row)
    episodeTagIds.set(`${Number(ep.season)}:${number}`, tag.id)
  }

  // 3. questions
  for (const q of questions) {
    const difficulty = DIFFICULTY.has(q.difficulty) ? q.difficulty : 'medium'
    const type = FORMAT.has(q.type) ? q.type : 'open'

    if (!difficultyTagIds.has(difficulty)) {
      difficultyTagIds.set(difficulty, (await ensureTag(difficulty, { label: titleCase(difficulty), category: 'difficulty', content_type: 'any' })).id)
    }
    if (!formatTagIds.has(type)) {
      formatTagIds.set(type, (await ensureTag(type, { label: type === 'open' ? 'Open' : 'Multiple choice', category: 'format', content_type: 'any' })).id)
    }

    const tagIds = new Set([seriesTag.id, difficultyTagIds.get(difficulty), formatTagIds.get(type)])
    let seasonNumber = null
    let episodeNumber = null

    for (const raw of Array.isArray(q.tags) ? q.tags : []) {
      const tag = normaliseTag(raw)
      if (!tag || tag === series || DIFFICULTY.has(tag) || FORMAT.has(tag)) continue

      const seasonMatch = SEASON_RE.exec(tag)
      if (seasonMatch) {
        seasonNumber = Number(seasonMatch[1])
        const season = await ensureSeason(seasonNumber)
        tagIds.add(seasonTagIds.get(seasonNumber))
        continue
      }

      const episodeMatch = /^episode\s+(\d+)$/.exec(tag)
      if (episodeMatch && seasonNumber !== null && episodeIds.has(`${seasonNumber}:${Number(episodeMatch[1])}`)) {
        episodeNumber = Number(episodeMatch[1])
        tagIds.add(episodeTagIds.get(`${seasonNumber}:${episodeNumber}`))
        continue
      }

      const category = scope.get(tag) || 'topic'
      const tagRow = await ensureTag(tag, { label: titleCase(tag), category, content_type: 'any' })
      tagIds.add(tagRow.id)
    }

    const body = {
      external_id: String(q.id),
      question: String(q.question),
      answer: String(q.answer),
      difficulty,
      type,
      options: Array.isArray(q.options) ? q.options : null,
      title: title.id,
      tags: [...tagIds].filter(Boolean),
      colour: typeof q.color === 'string' ? q.color.slice(0, 9) : ''
    }

    if (seasonNumber !== null) body.season = seasonIds.get(seasonNumber).id
    if (episodeNumber !== null && seasonNumber !== null) body.episode = episodeIds.get(`${seasonNumber}:${episodeNumber}`).id

    const existing = existingQuestions.get(body.external_id)
    if (DRY) continue
    if (!existing) {
      const created = await api('/api/collections/questions/records', { method: 'POST', body })
      existingQuestions.set(body.external_id, created)
      stats.questionsCreated += 1
    } else {
      await api(`/api/collections/questions/records/${existing.id}`, { method: 'PATCH', body })
      stats.questionsUpdated += 1
    }
  }

  return { series, seriesTagId: seriesTag.id, seasonTagIds }
}

/* --------------------------------------------------------- system decks seed */

/** The four hard defaults the app ships (see card-reading-settings.ts). */
function systemDeckSeeds(tagIds) {
  const tag = name => tagIds.get(normaliseTag(name))
  const slotsFor = (count, tags) => Array.from({ length: count }, (_, i) => ({
    position: i + 1, colour: '#4CAF50', title: '', tags: tags.map(n => tag(n)).filter(Boolean)
  }))

  return [
    {
      deck: {
        slug: 'friends-6', name: 'Friends Trivia 6',
        description: 'Six cards, six questions each — all Friends.',
        mode: 'card-reading', game_type: 'one-for-one', questions_per_card: 6, turns: 6,
        difficulty: 'all', player_mode: 'solo', player_count: 1, player_order: 'default',
        players: [{ name: '', colour: '#4CAF50' }], is_system: true
      },
      slots: slotsFor(6, ['friends'])
    },
    {
      deck: {
        slug: 'friends-10', name: 'Friends Trivia 10',
        description: 'Ten cards, ten questions each — the long Friends night.',
        mode: 'card-reading', game_type: 'one-for-one', questions_per_card: 10, turns: 10,
        difficulty: 'all', player_mode: 'solo', player_count: 1, player_order: 'default',
        players: [{ name: '', colour: '#4CAF50' }], is_system: true
      },
      slots: slotsFor(10, ['friends'])
    },
    {
      deck: {
        slug: 'mixed-6', name: 'Mixed Trivia 6',
        description: 'Six cards, six questions each — every dataset mixed in.',
        mode: 'card-reading', game_type: 'one-for-one', questions_per_card: 6, turns: 6,
        difficulty: 'all', player_mode: 'solo', player_count: 1, player_order: 'default',
        players: [{ name: '', colour: '#4CAF50' }], is_system: true
      },
      slots: slotsFor(6, [])
    },
    {
      deck: {
        slug: 'friends-trivia-mc', name: 'Friends Trivia — Multiple Choice',
        description: 'The classic multiple-choice Friends quiz — pick the right answer from four options.',
        mode: 'multiple-choice', game_type: 'one-for-one', questions_per_card: 1, turns: 10,
        difficulty: 'all', player_mode: 'solo', player_count: 1, player_order: 'default',
        players: [{ name: '', colour: '#4CAF50' }], is_system: true
      },
      slots: slotsFor(1, ['friends', 'multiple-choice'])
    }
  ]
}

async function seedSystemDecks() {
  const tagIds = new Map([...existingTags].map(([name, t]) => [name, t.id]))
  for (const seed of systemDeckSeeds(tagIds)) {
    if (DRY) continue
    let deck = existingDecks.get(seed.deck.slug)
    if (deck) {
      deck = await api(`/api/collections/decks/records/${deck.id}`, { method: 'PATCH', body: seed.deck })
    } else {
      deck = await api('/api/collections/decks/records', { method: 'POST', body: seed.deck })
      existingDecks.set(seed.deck.slug, deck)
      stats.decks += 1
    }
    const currentSlots = new Map((await listAll('deck_slots')).filter(s => s.deck === deck.id).map(s => [s.position, s]))
    for (const slot of seed.slots) {
      const row = currentSlots.get(slot.position)
      const body = { deck: deck.id, ...slot }
      if (row) await api(`/api/collections/deck_slots/records/${row.id}`, { method: 'PATCH', body })
      else {
        await api('/api/collections/deck_slots/records', { method: 'POST', body })
        stats.slots += 1
      }
    }
    // drop slots the deck no longer has (e.g. questionsPerCard was lowered)
    for (const [position, row] of currentSlots) {
      if (position > seed.slots.length) await api(`/api/collections/deck_slots/records/${row.id}`, { method: 'DELETE' })
    }
  }
}

/* -------------------------------------------------------------------- run it */

console.log(`PocketBase: ${BASE}${DRY ? ' (dry run)' : ''}`)
for (const file of bankFiles) {
  const { series } = await importBank(file)
  console.log(`  bank ${file} -> title '${series}'`)
}
await seedSystemDecks()

const totals = DRY
  ? '(dry run — nothing written)'
  : `questions ${existingQuestions.size} · tags ${existingTags.size} · titles ${existingTitles.size} · seasons ${existingSeasons.size}`

console.log('created:', JSON.stringify(stats))
console.log('in DB now:', totals)
