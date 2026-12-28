/**
 * GET /api/decks — the deck list the caller may see.
 *
 * Signed in: the seeded system decks + the caller's own decks (PocketBase's
 * decks listRule scopes it: `is_system = true || owner = @request.auth.id`).
 * Guest: the system decks only (they are public-read).
 *
 * Every deck comes back in the app's CardReadingDeck shape — settings
 * flattened, slot tag relations resolved to tag names, slots ordered by
 * position (see layers/trivia/app/utils/deck-records.ts).
 */
import { isPbTokenValid } from '~~/app/utils/pb-auth'

export default defineEventHandler(async (event) => {
  const pb = useServerPocketBase(event)
  const token = pb.authStore.token
  const authenticated = Boolean(token && isPbTokenValid(token) && pb.authStore.record?.id)

  try {
    const decks = await listDecksForClient(pb)
    return { decks, authenticated }
  }
  catch (err) {
    throw createError({
      statusCode: 502,
      statusMessage: 'PocketBase unavailable',
      message: pocketBaseErrorMessage(err, 'Could not reach PocketBase to list decks.')
    })
  }
})
