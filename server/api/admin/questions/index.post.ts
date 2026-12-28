/**
 * POST /api/admin/questions — add a question to the bank (admin only).
 *
 * Body: `{ question, answer, type, options, pack, tags, externalId? }`.
 * `options` (4+ entries) is required when `type = "multiple-choice"`; `tags`
 * are tag record ids. The PocketBase `questions` hook enforces the same
 * options rule server-side.
 */
export default defineEventHandler(async (event) => {
  const { admin } = await requireAdmin(event)
  const body = await readBody(event).catch(() => null)
  const input = adminQuestionInputFromBody(body)
  try {
    const question = await createAdminQuestion(admin, input)
    return { question }
  }
  catch (err) {
    rethrowAdminError(err, 'create the question')
  }
})
