/**
 * DELETE /api/admin/questions/:id — remove a question from the bank (admin only).
 */
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Missing question id', message: 'Missing question id.' })
  }

  const { admin } = await requireAdmin(event)
  try {
    return await deleteAdminQuestion(admin, id)
  }
  catch (err) {
    rethrowAdminError(err, 'delete the question')
  }
})
