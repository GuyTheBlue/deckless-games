/**
 * POST /api/sessions — persist a game the table just dealt.
 *
 * Body: the session write payload (game_type, status, X/N/difficulty, the
 * frozen slot_config strip, the seats snapshot, the pointers and `state` — the
 * resume snapshot of the dealt cards + marks), plus `deck`: a deck REFERENCE
 * (system deck slug like `friends-6`, or a custom deck record id) that the
 * store resolves to the decks record id.
 *
 * The row belongs to the caller (`owner = @request.auth.id`). Returns
 * `{ session }` — the stored record, whose `id` the client then PATCHes.
 */
export default defineEventHandler(async (event) => {
  const { pb, record } = requireSessionPocketBase(event)
  const body = await readBody(event).catch(() => null)

  try {
    const session = await createSessionForOwner(pb, record.id, body)
    return { session }
  }
  catch (err) {
    if (err && typeof err === 'object' && 'statusCode' in err) throw err
    const status = pocketBaseErrorStatus(err)
    if (status !== null && status < 500) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Invalid session',
        message: pocketBaseErrorMessage(err, 'The session could not be saved.')
      })
    }
    throw createError({
      statusCode: 502,
      statusMessage: 'PocketBase unavailable',
      message: 'Could not reach PocketBase to save the session.'
    })
  }
})
