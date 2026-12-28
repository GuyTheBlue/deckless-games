/**
 * GET /api/admin/sessions — the newest 200 game sessions across ALL users
 * (in progress, finished and abandoned), each with its owner's name/email.
 * Admin only.
 */
export default defineEventHandler(async (event) => {
  const { admin } = await requireAdmin(event)
  try {
    return { sessions: await listAdminSessions(admin) }
  }
  catch (err) {
    rethrowAdminError(err, 'list sessions')
  }
})
