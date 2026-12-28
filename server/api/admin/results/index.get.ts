/**
 * GET /api/admin/results — the newest 200 finished games (game_results) across
 * ALL users, each with its owner's name/email. Admin only.
 */
export default defineEventHandler(async (event) => {
  const { admin } = await requireAdmin(event)
  try {
    return { results: await listAdminResults(admin) }
  }
  catch (err) {
    rethrowAdminError(err, 'list results')
  }
})
