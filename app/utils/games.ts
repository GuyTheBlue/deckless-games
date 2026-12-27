/**
 * Games registry — the landing menu reads GAMES.
 *
 * There is ONE game: Card Reading Trivia. Decks are just configurations of it
 * (name, tags, settings), not separate game types.
 *
 * OFF_MENU_GAMES holds playable routes that are NOT on the landing menu: the
 * multiple-choice Friends trivia page is reached as a deck/preset of the game
 * (the "Friends Trivia — Multiple Choice" deck), never as a menu card.
 *
 * Every entry names the `feature` (layer) it belongs to, so a disabled layer
 * disappears from the menu (and 404s as a route) instead of leaving a dead link.
 */
import type { GameSummary, QuestionType } from '~/types/game'

/** The classic multiple-choice Friends trivia page — reached from a deck. */
export const MULTIPLE_CHOICE_ROUTE = '/game/friends-trivia'

/** The one game on the landing menu. */
export const GAMES: GameSummary[] = [
  {
    id: 'card-reading',
    feature: 'trivia',
    title: 'Card Reading Trivia',
    tagline: 'One player reads the question aloud, the table calls the answer. Reveal it, mark it right or wrong, jump between cards as you please.',
    players: '1-6 players',
    accent: '#35e0ff',
    route: '/game/card-reading'
  }
]

/** Playable routes that stay off the landing menu (reached through a deck). */
export const OFF_MENU_GAMES: GameSummary[] = [
  {
    id: 'friends-trivia',
    feature: 'trivia',
    title: 'Friends Trivia — Multiple Choice',
    tagline: 'The classic multiple-choice Friends quiz, played from the Multiple Choice deck.',
    players: '1-6 players',
    accent: '#ffd93d',
    route: MULTIPLE_CHOICE_ROUTE
  }
]

/** Games whose layer is enabled in this build — this is what the landing menu shows. */
export function availableGames(features: Record<string, boolean> = {}): GameSummary[] {
  return GAMES.filter(game => features[game.feature] !== false)
}

/** Every playable game route (menu + off-menu), for route lookups. */
export function playableGames(features: Record<string, boolean> = {}): GameSummary[] {
  return [...GAMES, ...OFF_MENU_GAMES].filter(game => features[game.feature] !== false)
}

export function findGame(id: string, features: Record<string, boolean> = {}): GameSummary | undefined {
  return playableGames(features).find(game => game.id === id)
}

/**
 * The question FORMAT a game deals. The multiple-choice Friends trivia page
 * only ever deals multiple-choice questions — open (read-it-out) questions
 * never leak into it; every other game deals the whole bank.
 */
export function gameQuestionType(id: string): QuestionType | 'all' {
  return id === 'friends-trivia' ? 'multiple-choice' : 'all'
}
