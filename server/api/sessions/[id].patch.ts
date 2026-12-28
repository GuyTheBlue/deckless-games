/**
 * PATCH /api/sessions/:id — write the session's pointers + snapshot after a
 * turn (new card, pick, reveal, mark, reader/answerer switch, abandon).
 *
 * Body: the same session write payload POST /api/sessions takes. The snapshot
 * is the whole deal + marks, so the last write wins — that is what makes the
 * table resumable after a reload or on another device.
 */
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Missing session id', message: 'Missing session id.' })
  }

  const { pb, record } = requireSessionPocketBase(event)
  const body = await readBody(event).catch(() => null)

  try {
    const session = await updateSessionForOwner(pb, record.id, id, body)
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
