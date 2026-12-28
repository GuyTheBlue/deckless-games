/**
 * GET /api/sessions/:id — one of the caller's sessions, snapshot included.
 *
 * This is what the resume flow reads: the record's pointers + `slot_config` +
 * `state` are handed to the session-records mapping, which rebuilds the live
 * game (resumeCardReading / resumeFreePlay) against the question bank.
 */
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Missing session id', message: 'Missing session id.' })
  }

  const { pb, record } = requireSessionPocketBase(event)

  try {
    const session = await getSessionForOwner(pb, record.id, id)
    return { session }
  }
  catch (err) {
    if (err && typeof err === 'object' && 'statusCode' in err) throw err
    throw createError({
      statusCode: 502,
      statusMessage: 'PocketBase unavailable',
      message: pocketBaseErrorMessage(err, 'Could not reach PocketBase to load the session.')
    })
  }
})
