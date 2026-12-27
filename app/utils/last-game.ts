/**
 * "Last game played" — what the nav CONTINUE button resumes.
 *
 * The nav used to carry a PLAY button hard-wired to one game, which was
 * redundant next to the landing menu's game cards. Instead the shell records
 * the last game route the player had open (localStorage, key
 * `guy-games:last-game`) and the nav offers CONTINUE only when there is a real,
 * enabled game route to go back to. Storage access is defensive: a disabled or
 * full storage just means CONTINUE stays hidden, the games still work.
 */
import type { GameSummary } from '~/types/game'
import { availableGames } from './games'

/** localStorage key — route of the last game the player had open. */
export const LAST_GAME_KEY = 'guy-games:last-game'

/** Is `route` the route of one of the given games? */
export function isGameRoute(route: string, games: readonly GameSummary[]): boolean {
  return games.some(game => game.route === route)
}

/**
 * The stored last-game route, or null when nothing usable is stored.
 * A stored route whose layer is disabled (or that no longer exists) reads as
 * null, so a dead link can never resurface in the nav.
 */
export function readLastGame(storage: Storage, features: Record<string, boolean> = {}): string | null {
  try {
    const stored = storage.getItem(LAST_GAME_KEY)
    if (!stored) return null
    return isGameRoute(stored, availableGames(features)) ? stored : null
  }
  catch {
    // Storage can throw (private mode, disabled cookies) — no CONTINUE button.
    return null
  }
}

/** Remember `route` as the last game played. Non-game routes are ignored. */
export function writeLastGame(storage: Storage, route: string, features: Record<string, boolean> = {}): void {
  try {
    if (!isGameRoute(route, availableGames(features))) return
    storage.setItem(LAST_GAME_KEY, route)
  }
  catch {
    // Quota / disabled storage — CONTINUE stays hidden for this session.
  }
}
