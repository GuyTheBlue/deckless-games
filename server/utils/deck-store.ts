/**
 * Deck storage on the server — the session PocketBase client reads and writes
 * the `decks` + `deck_slots` collections (docs/pocketbase-schema.md §8).
 *
 *   listDecksForClient(pb)                       system decks + the caller's own
 *   createDeckForOwner(pb, ownerId, draft)       new deck row + its slot rows
 *   updateDeckForOwner(pb, ownerId, deckId, draft)  overwrite + reconcile slots
 *
 * Every call runs with the caller's own session token, so PocketBase's API
 * rules (owner = @request.auth.id, deck_slots via deck.owner) are the access
 * control; the explicit owner / is_system checks here just turn a rule denial
 * into a clear 403/404 instead of an empty PocketBase 400.
 *
 * Slots: one row per question on a card, `position` 1..questions_per_card.
 * An update rewrites them in place by position (unique (deck, position) never
 * conflicts), creates positions the deck did not have yet and deletes the ones
 * it no longer has.
 */
import type PocketBase from 'pocketbase'
import {
  deckFromRecords,
  deckTagIdIndex,
  deckTagNameIndex,
  decksFromRecords,
  deckWritePayload
} from '~~/layers/trivia/app/utils/deck-records'
import type {
  DeckSlotPayload,
  DeckWriteDraft,
  PbDeckRecord,
  PbDeckSlotRecord,
  PbDeckTagRecord
} from '~~/layers/trivia/app/utils/deck-records'
import {
  normaliseCardReadingSettings,
  normaliseDeckDescription,
  normaliseDeckMode,
  normaliseDeckName
} from '~~/layers/trivia/app/utils/card-reading-settings'
import type { CardReadingDeck } from '~~/layers/trivia/app/utils/card-reading-settings'

/** Every tag row (id + name) — the vocabulary slot tag relations point at. */
export async function loadDeckTags(pb: PocketBase): Promise<PbDeckTagRecord[]> {
  return await pb.collection('tags').getFullList<PbDeckTagRecord>({ fields: 'id,name', sort: 'name' })
}

/**
 * The deck list the signed-in caller may see: the system decks plus their own
 * (PocketBase's decks listRule filters by owner; a guest only sees the system
 * ones).
 */
export async function listDecksForClient(pb: PocketBase): Promise<CardReadingDeck[]> {
  const [decks, slots, tags] = await Promise.all([
    pb.collection('decks').getFullList<PbDeckRecord>({ sort: 'created' }),
    pb.collection('deck_slots').getFullList<PbDeckSlotRecord>({ sort: 'position' }),
    loadDeckTags(pb)
  ])
  return decksFromRecords(decks, slots, tags)
}

/** Read one deck back out of PocketBase in the app's shape. */
export async function fetchDeckForClient(pb: PocketBase, deckId: string): Promise<CardReadingDeck> {
  const record = await pb.collection('decks').getOne<PbDeckRecord>(deckId)
  const slots = await pb.collection('deck_slots').getFullList<PbDeckSlotRecord>({
    filter: `deck = "${deckId}"`,
    sort: 'position'
  })
  const tags = await loadDeckTags(pb)
  const deck = deckFromRecords(record, slots, deckTagNameIndex(tags))
  if (!deck) {
    throw createError({ statusCode: 502, statusMessage: 'Deck unreadable', message: 'The saved deck could not be read back.' })
  }
  return deck
}

/** Clean + validate the request body into a deck draft (400 when nameless). */
export function deckDraftFromBody(body: unknown): DeckWriteDraft {
  const source = (body && typeof body === 'object' ? body : {}) as {
    name?: unknown
    description?: unknown
    mode?: unknown
    favourite?: unknown
    settings?: unknown
  }
  const name = normaliseDeckName(source.name)
  if (!name) {
    throw createError({ statusCode: 400, statusMessage: 'Deck name required', message: 'A deck needs a name.' })
  }
  return {
    name,
    description: normaliseDeckDescription(source.description),
    mode: normaliseDeckMode(source.mode),
    favourite: source.favourite === undefined ? undefined : source.favourite === true,
    settings: normaliseCardReadingSettings(source.settings ?? {})
  }
}

/**
 * Write one deck's slots to match `slots` exactly: existing positions are
 * updated in place (colour, title, tags), new positions are created and any
 * position the deck no longer has is deleted. Deleting first is what keeps the
 * unique (deck, position) index happy.
 */
export async function syncDeckSlots(pb: PocketBase, deckId: string, slots: readonly DeckSlotPayload[]): Promise<void> {
  const existing = await pb.collection('deck_slots').getFullList<PbDeckSlotRecord>({
    filter: `deck = "${deckId}"`,
    sort: 'position'
  })
  const byPosition = new Map<number, PbDeckSlotRecord>()
  for (const row of existing) byPosition.set(Math.trunc(Number(row.position ?? 0)), row)

  const wanted = new Set(slots.map(slot => slot.position))
  for (const row of existing) {
    const position = Math.trunc(Number(row.position ?? 0))
    if (!wanted.has(position) && row.id) await pb.collection('deck_slots').delete(row.id)
  }

  for (const slot of slots) {
    const row = byPosition.get(slot.position)
    const fields = { colour: slot.colour, title: slot.title, tags: slot.tags }
    if (row?.id) {
      await pb.collection('deck_slots').update(row.id, fields)
    }
    else {
      await pb.collection('deck_slots').create({ deck: deckId, position: slot.position, ...fields })
    }
  }
}

/** Create a deck owned by `ownerId` (custom deck: slug stays empty, id is the record id). */
export async function createDeckForOwner(
  pb: PocketBase,
  ownerId: string,
  draft: DeckWriteDraft
): Promise<CardReadingDeck> {
  const tags = await loadDeckTags(pb)
  const payload = deckWritePayload(draft, deckTagIdIndex(tags))

  const created = await pb.collection('decks').create<PbDeckRecord>({
    ...payload.record,
    owner: ownerId,
    is_system: false
  })

  for (const slot of payload.slots) {
    await pb.collection('deck_slots').create({
      deck: created.id,
      position: slot.position,
      colour: slot.colour,
      title: slot.title,
      tags: slot.tags
    })
  }

  return await fetchDeckForClient(pb, created.id)
}

/**
 * Overwrite one of the caller's own decks + reconcile its slots. A system deck
 * or another user's deck is refused with 403 — the caller may only change what
 * they own.
 */
export async function updateDeckForOwner(
  pb: PocketBase,
  ownerId: string,
  deckId: string,
  draft: DeckWriteDraft
): Promise<CardReadingDeck> {
  let existing: PbDeckRecord
  try {
    existing = await pb.collection('decks').getOne<PbDeckRecord>(deckId)
  }
  catch (err) {
    const status = pocketBaseErrorStatus(err)
    if (status === 404 || status === 400) {
      throw createError({ statusCode: 404, statusMessage: 'Deck not found', message: 'Deck not found.' })
    }
    throw createError({ statusCode: 502, statusMessage: 'PocketBase unavailable', message: 'Could not reach PocketBase to load the deck.' })
  }

  if (existing.is_system === true || existing.owner !== ownerId) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden', message: 'Only your own decks can be changed.' })
  }

  const tags = await loadDeckTags(pb)
  const favourite = draft.favourite === undefined ? existing.favourite === true : draft.favourite === true
  const payload = deckWritePayload({ ...draft, favourite }, deckTagIdIndex(tags))

  await pb.collection('decks').update(deckId, payload.record)
  await syncDeckSlots(pb, deckId, payload.slots)

  return await fetchDeckForClient(pb, deckId)
}
