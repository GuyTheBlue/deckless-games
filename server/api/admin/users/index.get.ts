/**
 * GET /api/admin/users — every users account (admin only).
 *
 * The admin area needs the full list (include system, verified flags) without
 * PocketBase user secrets. 401 when signed out, 403 for a non-admin.
 */
export default defineEventHandler(async (event) => {
  const { admin } = await requireAdmin(event)
  try {
    return { users: await listAdminUsers(admin) }
  }
  catch (err) {
    rethrowAdminError(err, 'list users')
  }
})
