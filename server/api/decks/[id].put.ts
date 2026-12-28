/**
 * PUT /api/decks/:id — overwrite one of the caller's own decks in place.
 *
 * Body: `{ name, description, mode, settings }`. The deck row is updated and
 * its slot rows are reconciled with the new question count / colours / titles
 * / tag filters. A system deck or another user's deck is refused with 403.
 */
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Missing deck id', message: 'Missing deck id.' })
  }

  const { pb, record } = requireSessionPocketBase(event)
  const body = await readBody(event).catch(() => null)
  const draft = deckDraftFromBody(body)

  try {
    const deck = await updateDeckForOwner(pb, record.id, id, draft)
    return { deck }
  }
  catch (err) {
    if (err && typeof err === 'object' && 'statusCode' in err) throw err
    const status = pocketBaseErrorStatus(err)
    if (status === 404) {
      throw createError({ statusCode: 404, statusMessage: 'Deck not found', message: 'Deck not found.' })
    }
    if (status === 403) {
      throw createError({ statusCode: 403, statusMessage: 'Forbidden', message: 'Only your own decks can be changed.' })
    }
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
