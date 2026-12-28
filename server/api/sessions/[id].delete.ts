/**
 * DELETE /api/sessions/:id — drop one of the caller's sessions (its
 * game_results row cascades away with it).
 */
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Missing session id', message: 'Missing session id.' })
  }

  const { pb, record } = requireSessionPocketBase(event)

  try {
    await deleteSessionForOwner(pb, record.id, id)
    return { ok: true, id }
  }
  catch (err) {
    if (err && typeof err === 'object' && 'statusCode' in err) throw err
    throw createError({
      statusCode: 502,
      statusMessage: 'PocketBase unavailable',
      message: pocketBaseErrorMessage(err, 'Could not reach PocketBase to delete the session.')
    })
  }
})
