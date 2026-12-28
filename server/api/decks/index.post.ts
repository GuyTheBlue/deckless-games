/**
 * POST /api/decks — save a new custom deck for the signed-in caller.
 *
 * Body: `{ name, description, mode, settings }` (the app's deck draft — the
 * settings object is flattened to the deck row + one deck_slots row per
 * question slot). The deck is owned by the caller (`owner = @request.auth.id`)
 * and is never a system deck. Returns `{ deck }` in the app's shape (its id is
 * the PocketBase record id).
 */
export default defineEventHandler(async (event) => {
  const { pb, record } = requireSessionPocketBase(event)
  const body = await readBody(event).catch(() => null)
  const draft = deckDraftFromBody(body)

  try {
    const deck = await createDeckForOwner(pb, record.id, draft)
    return { deck }
  }
  catch (err) {
    if (err && typeof err === 'object' && 'statusCode' in err) throw err
    const status = pocketBaseErrorStatus(err)
    if (status !== null && status < 500) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Invalid deck',
        message: pocketBaseErrorMessage(err, 'The deck could not be saved.')
      })
    }
    throw createError({
      statusCode: 502,
      statusMessage: 'PocketBase unavailable',
      message: 'Could not reach PocketBase to save the deck.'
    })
  }
})
