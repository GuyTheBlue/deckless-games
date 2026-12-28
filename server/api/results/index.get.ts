/**
 * GET /api/results — the signed-in caller's game history (game_results rows),
 * newest finished first. Each row is the ResultSummary: deck name, game type,
 * the span, the tally and the per-seat breakdown.
 */
export default defineEventHandler(async (event) => {
  const { pb, record } = requireSessionPocketBase(event)

  try {
    const results = await listResultsForOwner(pb, record.id)
    return { results }
  }
  catch (err) {
    if (err && typeof err === 'object' && 'statusCode' in err) throw err
    throw createError({
      statusCode: 502,
      statusMessage: 'PocketBase unavailable',
      message: pocketBaseErrorMessage(err, 'Could not reach PocketBase to list results.')
    })
  }
})
