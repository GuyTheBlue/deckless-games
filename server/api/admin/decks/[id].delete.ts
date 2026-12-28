/**
 * DELETE /api/admin/decks/:id — remove any deck, system decks included.
 * Slots cascade with the deck; existing games keep their `deck_name` snapshot.
 */
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Missing deck id', message: 'Missing deck id.' })
  }

  const { admin } = await requireAdmin(event)
  try {
    return await deleteAdminDeck(admin, id)
  }
  catch (err) {
    rethrowAdminError(err, 'delete the deck')
  }
})
