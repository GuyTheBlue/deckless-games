/**
 * PATCH /api/admin/decks/:id — edit any deck, system decks included.
 *
 * Body: `{ name, description, mode, settings }` — the same deck draft
 * POST/PUT /api/decks take. Slots are reconciled by position; `owner`, `slug`
 * and `is_system` are kept, so a shipped deck stays a shipped deck.
 */
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Missing deck id', message: 'Missing deck id.' })
  }

  const { admin } = await requireAdmin(event)
  const body = await readBody(event).catch(() => null)
  const draft = deckDraftFromBody(body)

  try {
    const deck = await updateAdminDeck(admin, id, draft)
    return { deck }
  }
  catch (err) {
    rethrowAdminError(err, 'save the deck')
  }
})
