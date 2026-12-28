/**
 * GET /api/admin/questions — one page of the question bank (admin only).
 *
 * Query: `?q=<search>&pack=<pack id>&page=1&perPage=25` (`perPage` capped at
 * 100). Returns `{ items, totalItems, page, perPage, totalPages, packs, tags }`
 * — the taxonomy rides along so the admin editor can populate its pickers from
 * the same response.
 */
export default defineEventHandler(async (event) => {
  const { admin } = await requireAdmin(event)
  const query = getQuery(event)
  try {
    return await listAdminQuestions(admin, {
      search: String(query.q ?? ''),
      pack: String(query.pack ?? ''),
      page: Number(query.page ?? 1),
      perPage: Number(query.perPage ?? 25)
    })
  }
  catch (err) {
    rethrowAdminError(err, 'list questions')
  }
})
