/**
 * DELETE /api/decks/:id — delete one of the caller's own decks (requires auth).
 *
 * Session client (user-scoped write). Ownership is checked explicitly before
 * the delete so a system deck (owner-less) or another user's deck never even
 * reaches PocketBase's delete call; PocketBase's own deleteRule is the
 * backstop.
 */
interface DeckRow {
  id: string
  is_system?: boolean
  owner?: string
}

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Missing deck id', message: 'Missing deck id.' })
  }

  const { pb, record } = requireSessionPocketBase(event)

  let deck: DeckRow
  try {
    deck = await pb.collection('decks').getOne<DeckRow>(id)
  }
  catch (err) {
    const status = pocketBaseErrorStatus(err)
    if (status === 404 || status === 400) {
      throw createError({ statusCode: 404, statusMessage: 'Deck not found', message: 'Deck not found.' })
    }
    throw createError({ statusCode: 502, statusMessage: 'PocketBase unavailable', message: 'Could not reach PocketBase to load the deck.' })
  }

  if (deck.is_system === true || deck.owner !== record.id) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden', message: 'Only your own decks can be deleted.' })
  }

  try {
    await pb.collection('decks').delete(id)
    return { ok: true, id }
  }
  catch (err) {
    const status = pocketBaseErrorStatus(err)
    if (status === 404) {
      throw createError({ statusCode: 404, statusMessage: 'Deck not found', message: 'Deck not found.' })
    }
    if (status === 403) {
      throw createError({ statusCode: 403, statusMessage: 'Forbidden', message: 'Only your own decks can be deleted.' })
    }
    throw createError({ statusCode: 502, statusMessage: 'PocketBase unavailable', message: 'Could not reach PocketBase to delete the deck.' })
  }
})
