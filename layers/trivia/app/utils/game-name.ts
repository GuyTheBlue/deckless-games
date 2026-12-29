/**
 * Game name — the optional custom name a table gives a dealt game (e.g.
 * "Sunday Night Trivia"). Pure, dependency-free, so unit tests import it
 * directly.
 *
 * The name is OPTIONAL: an empty/blank name means "no custom name", and
 * everywhere it is displayed the deck name is the fallback
 * (`gameDisplayName`). Stored alongside the session and the result row so the
 * CONTINUE list, GAME HISTORY and the in-game title can show it.
 *
 * Max length matches the PocketBase text column (60).
 */
export const MAX_GAME_NAME = 60

/** Clean a custom game name: trimmed, whitespace collapsed, capped. Non-strings become ''. */
export function normaliseGameName(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value.trim().replace(/\s+/g, ' ').slice(0, MAX_GAME_NAME)
}

/**
 * What the UI shows for a game: the custom name when there is one, otherwise
 * the deck name (the default). Never empty when a deck name exists.
 */
export function gameDisplayName(name: unknown, deckName: unknown): string {
  const custom = normaliseGameName(name)
  if (custom) return custom
  return normaliseGameName(deckName)
}
