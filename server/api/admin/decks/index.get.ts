/**
 * GET /api/admin/decks — every deck: the seeded system decks + every player's
 * custom decks, with slots resolved to the app's CardReadingDeck shape plus
 * `recordId` (what PATCH/DELETE take), `isSystem` and owner details.
 */
export default defineEventHandler(async (event) => {
  const { admin } = await requireAdmin(event)
  try {
    return { decks: await listAdminDecks(admin) }
  }
  catch (err) {
    rethrowAdminError(err, 'list decks')
  }
})
