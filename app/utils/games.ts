/**
 * Games registry — the landing menu reads this list.
 *
 * Every entry names the `feature` (layer) it belongs to, so a disabled layer
 * disappears from the menu instead of leaving a dead link. Native to the app
 * shell, but a new game is one entry here plus its layer.
 */
import type { GameSummary } from '~/types/game'

export const GAMES: GameSummary[] = [
  {
    id: 'friends-trivia',
    feature: 'trivia',
    title: 'Friends Trivia',
    tagline: '727 questions straight out of Central Perk. Read the card, call the answer.',
    players: '1-6 players',
    accent: '#ffd93d',
    route: '/game/friends-trivia'
  }
]

/** Games whose layer is enabled in this build. */
export function availableGames(features: Record<string, boolean> = {}): GameSummary[] {
  return GAMES.filter(game => features[game.feature] !== false)
}

export function findGame(id: string, features: Record<string, boolean> = {}): GameSummary | undefined {
  return availableGames(features).find(game => game.id === id)
}
