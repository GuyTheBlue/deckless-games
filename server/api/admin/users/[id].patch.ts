/**
 * PATCH /api/admin/users/:id — change a user's role (`player` | `admin`).
 *
 * Body: `{ role: "player" | "admin" }`. An admin cannot demote themselves
 * (400) so the area never locks its current operator out. Writes through the
 * superuser client, which is what lets it past the users.role hook in
 * pocketbase/pb_hooks/users.pb.js.
 */
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Missing user id', message: 'Missing user id.' })
  }

  const { admin, user } = await requireAdmin(event)
  const body = await readBody(event).catch(() => null)
  const source = (body && typeof body === 'object' ? body : {}) as { role?: unknown }
  const role = normaliseAdminRole(source.role)

  try {
    const updated = await updateAdminUserRole(admin, id, role, user.id)
    return { user: updated }
  }
  catch (err) {
    rethrowAdminError(err, 'update the user role')
  }
})
