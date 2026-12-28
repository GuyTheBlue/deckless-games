/**
 * DELETE /api/admin/users/:id — remove a player account (admin only).
 *
 * The user's decks, game sessions and results cascade with the account
 * (PocketBase relations `owner` use cascadeDelete). An admin cannot delete
 * their own account here (400) — that would take the session with it.
 */
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Missing user id', message: 'Missing user id.' })
  }

  const { admin, user } = await requireAdmin(event)
  try {
    return await deleteAdminUser(admin, id, user.id)
  }
  catch (err) {
    rethrowAdminError(err, 'delete the user')
  }
})
