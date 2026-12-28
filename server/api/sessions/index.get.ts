/**
 * GET /api/sessions — the signed-in caller's game sessions.
 *
 * `?status=playing` (default) is the CONTINUE list: unfinished games, newest
 * activity first. `?status=finished`, `?status=abandoned` or `?status=all`
 * widen it. Each row is the light SessionSummary (id, deck name, game type,
 * seats, turn pointer, started/updated) — the resume snapshot is NOT sent here;
 * GET /api/sessions/:id carries it.
 */
export default defineEventHandler(async (event) => {
  const { pb, record } = requireSessionPocketBase(event)
  const query = getQuery(event)
  const status = parseStatusQuery(query.status)

  try {
    const sessions = await listSessionsForOwner(pb, record.id, status)
    return { sessions, status }
  }
  catch (err) {
    if (err && typeof err === 'object' && 'statusCode' in err) throw err
    throw createError({
      statusCode: 502,
      statusMessage: 'PocketBase unavailable',
      message: pocketBaseErrorMessage(err, 'Could not reach PocketBase to list sessions.')
    })
  }
})
