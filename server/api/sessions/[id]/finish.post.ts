/**
 * POST /api/sessions/:id/finish — the table is done: mark the session finished
 * and write its `game_results` row.
 *
 * Body: `{ session, result }` — `session` is the final session write payload
 * (the full deal + marks at finish time), `result` the finished-game summary
 * (duration, turns/questions played, correct/wrong/unanswered, per-seat
 * tallies). The session row goes to status `finished` with `finished_at`; the
 * result row is created, or overwritten when one already exists for the
 * session (unique (session) — a repeated finish never mints a second row).
 */
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Missing session id', message: 'Missing session id.' })
  }

  const { pb, record } = requireSessionPocketBase(event)
  const body = await readBody(event).catch(() => null)

  try {
    const { session, result } = await finishSessionForOwner(pb, record.id, id, body)
    return { session, result }
  }
  catch (err) {
    if (err && typeof err === 'object' && 'statusCode' in err) throw err
    const status = pocketBaseErrorStatus(err)
    if (status !== null && status < 500) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Invalid result',
        message: pocketBaseErrorMessage(err, 'The result could not be saved.')
      })
    }
    throw createError({
      statusCode: 502,
      statusMessage: 'PocketBase unavailable',
      message: 'Could not reach PocketBase to save the result.'
    })
  }
})
