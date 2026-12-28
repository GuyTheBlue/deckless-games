/**
 * GET /api/decks — deck management list (requires auth).
 *
 * Session client: PocketBase's decks listRule (`is_system = true || owner =
 * @request.auth.id`) returns the system decks plus only the caller's own
 * decks. Card/google fields only; no owner emails leak.
 */
interface DeckRow {
  id: string
  name?: string
  description?: string
  slug?: string
  is_system?: boolean
  owner?: string
  updated?: string
}

export default defineEventHandler(async (event) => {
  const { pb, record } = requireSessionPocketBase(event)

  try {
    const decks = await pb.collection('decks').getFullList<DeckRow>({ sort: '-updated' })
    return {
      decks: decks.map(deck => ({
        id: deck.id,
        name: deck.name ?? '',
        description: deck.description ?? '',
        slug: deck.slug ?? '',
        isSystem: deck.is_system === true,
        mine: deck.owner === record.id,
        updated: deck.updated ?? ''
      }))
    }
  }
  catch (err) {
    const status = pocketBaseErrorStatus(err)
    if (status === 401 || status === 403) {
      throw createError({ statusCode: 401, statusMessage: 'Unauthorized', message: 'Sign in to manage decks.' })
    }
    throw createError({ statusCode: 502, statusMessage: 'PocketBase unavailable', message: 'Could not reach PocketBase to list decks.' })
  }
})
