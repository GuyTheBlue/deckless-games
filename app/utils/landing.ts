/**
 * Landing page content — the category catalogue, the golden-deck rule and
 * the Buy Me a Coffee banner copy. Pure data + tiny helpers so the layout
 * and its tests read from one place (no component-local magic strings).
 */
import type { CardReadingDeck } from '~~/layers/trivia/app/utils/card-reading-settings'
import type { GameCategory } from '~~/layers/trivia/app/utils/game-category'

/** How many starred (golden) decks the landing page shows as quick access. */
export const MAX_GOLDEN_DECKS = 2

/** The Friends pack, shown as its dotted logo wordmark. */
export const FRIENDS_LOGO = 'F•R•I•E•N•D•S'

/** The Big Bang Theory pack wordmark — the show's logo is spelled out. */
export const BBT_LOGO = 'The Big Bang Theory'

/** The Buy Me a Coffee banner copy (verbatim, per the Boss's correction). */
export const COFFEE_BANNER_COPY = 'Someone needs to stay awake to make all this. And free. Please buy me a coffee :)'

/** Where the banner link sends people. */
export const COFFEE_URL = 'https://buymeacoffee.com/guymeaker'

/** Category icon names the pixel sprite component knows how to draw. */
export type LandingIconName = 'brain' | 'cards' | 'odd' | 'fancy' | 'naughty'

/** The minimal deck shape a golden-deck quick access card prints. */
export interface GoldenDeck {
  id: string
  name: string
  settings: Pick<CardReadingDeck['settings'], 'turns'>
  favourite?: boolean
}

export interface ComingSoonCategory {
  id: string
  title: string
  icon: LandingIconName
  blurb: string
}

/** The upcoming categories the landing page lists as "coming soon". */
export const COMING_SOON_CATEGORIES: ComingSoonCategory[] = [
  {
    id: 'decks-weve-seen',
    title: "DECKS WE'VE SEEN",
    icon: 'cards',
    blurb: 'Card games played with standard cards — poker, snap and the rest of the pack.'
  },
  {
    id: 'odd-decks',
    title: 'ODD DECKS',
    icon: 'odd',
    blurb: 'Oh Hell, Snap, fastest find, Battleship — the strange and the silly.'
  },
  {
    id: 'big-decks',
    title: 'BIG DECKS / FANCY DECKS',
    icon: 'fancy',
    blurb: 'Bigger, more complex games for a long night at the table.'
  },
  {
    id: 'naughty-decks',
    title: 'NAUGHTY DECKS',
    icon: 'naughty',
    blurb: 'Drinking games — handle with care.'
  }
]

/** Trivia category + Clever Decks copy. */
export const TRIVIA_CATEGORY_TITLE = 'TRIVIA'
export const CLEVER_DECKS_TITLE = 'CLEVER DECKS'

/** The pixel icon shown beside a game category on the CONTINUE / GAME HISTORY cards. */
export const GAME_CATEGORY_ICONS: Record<GameCategory, LandingIconName> = {
  'clever-decks': 'brain'
}

/** The category title printed beside that icon (matches the landing category box). */
export const GAME_CATEGORY_LABELS: Record<GameCategory, string> = {
  'clever-decks': CLEVER_DECKS_TITLE
}

/** The icon for a category (unknown/empty → the Clever Decks brain). */
export function gameCategoryIcon(category: unknown): LandingIconName {
  return GAME_CATEGORY_ICONS[category as GameCategory] ?? GAME_CATEGORY_ICONS['clever-decks']
}

/** The display label for a category (unknown/empty → CLEVER DECKS). */
export function gameCategoryLabel(category: unknown): string {
  return GAME_CATEGORY_LABELS[category as GameCategory] ?? CLEVER_DECKS_TITLE
}

/** `1 PLAYER` / `2 PLAYERS` / `SOLO` — the seat count printed on a card. */
export function playerCountLabel(count: number): string {
  const players = Math.max(0, Math.trunc(Number(count) || 0))
  if (players === 0) return 'SOLO'
  return `${players} PLAYER${players === 1 ? '' : 'S'}`
}
export const CLEVER_DECKS_BLURB = 'Trivia games, one device — all current games fit here.'
export const LONELY_DECK_LABEL = 'LONELY DECKS'
export const LONELY_DECK_DEVICE_LABEL = '1 DEVICE'
export const POPULAR_DECK_LABEL = '2+ devices'
export const POPULAR_DECKS_BLURB = 'Invite other players to a game on their own device.'
export const COMING_SOON_LABEL = 'COMING SOON'
export const IN_DEVELOPMENT_LABEL = 'IN DEVELOPMENT'

/**
 * The golden (starred) decks the landing page may show: the player's own
 * starred custom decks, capped at MAX_GOLDEN_DECKS. A guest gets none, even
 * if a cached deck carries a star — the quick-access list is a signed-in
 * feature only.
 */
export function goldenDecksFor<T extends { favourite?: boolean }>(
  decks: readonly T[],
  signedIn: boolean
): T[] {
  if (!signedIn) return []
  return decks.filter(deck => deck.favourite === true).slice(0, MAX_GOLDEN_DECKS)
}

/** "6 CARDS" / "1 CARD" — the card count printed on a golden-deck quick access card. */
export function deckCardCountLabel(deck: Pick<GoldenDeck, 'settings'>): string {
  const turns = Math.max(1, Math.trunc(Number(deck.settings.turns) || 1))
  return `${turns} CARD${turns === 1 ? '' : 'S'}`
}
