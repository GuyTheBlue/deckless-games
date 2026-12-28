/**
 * PATCH /api/admin/questions/:id — edit a question in the bank (admin only).
 *
 * Body: the same shape as POST (a full replacement of the editable fields).
 * `externalId` omitted means "keep the existing external_id".
 */
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Missing question id', message: 'Missing question id.' })
  }

  const { admin } = await requireAdmin(event)
  const body = await readBody(event).catch(() => null)
  const input = adminQuestionInputFromBody(body)
  try {
    const question = await updateAdminQuestion(admin, id, input)
    return { question }
  }
  catch (err) {
    rethrowAdminError(err, 'save the question')
  }
})
