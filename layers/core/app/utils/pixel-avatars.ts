/**
 * Retro pixel-avatar catalogue (kanban:t_ab545d3b@deckless-games).
 *
 * Replaces photo uploads: a player picks one of these pre-made 8-bit
 * characters and the users.avatar field stores the avatar ID (a plain string,
 * never a file). Everything here is DATA — the component (PixelAvatar.vue)
 * paints it and the server route validates against it.
 *
 *   { id, name, shape, palette, rows }
 *
 *   id       stable kebab id stored on the user record (e.g. friends-monica)
 *   name     display name printed under the avatar in the picker
 *   shape    the base silhouette the rows are clipped to:
 *            circle | square | rectangle | triangle
 *   palette  the colours this character is painted with (must match rows)
 *   rows     one hex colour per HORIZONTAL pixel row, top to bottom (8 rows):
 *            hair, skin, eyebrows, eyes, jaw, clothing, legs, shoes
 *            (the Friends strip from the card: Monica = black hair line, skin
 *            line, black eyebrows, blue eyes, skin jaw, red dress, skin legs,
 *            black shoes)
 *
 * Adding a character later (Gunter, Richard, Ursula, BBT cast...) is one entry
 * in PIXEL_AVATARS — no component or schema change. Rows are validated in
 * tests/unit/pixel-avatars.test.ts (8 rows, real hex, every colour declared in
 * the palette, ids unique).
 *
 * Colours are avatar ART DATA (the Friends logo triad + a small neutral ink
 * set), not theme tokens: this file never restyles the app's NES palette.
 */

/** The three colours of the Friends logo — the avatar triad. */
export const FRIENDS_PALETTE = {
  red: '#E53935',
  blue: '#1E88E5',
  yellow: '#FDD835'
} as const

/** Shared neutrals: outline/shoes black, skin, the hair browns, denim. */
export const PIXEL_AVATAR_INK = {
  black: '#0b0b1a',
  skin: '#f2c99b',
  hairChestnut: '#4a2c17',
  hairBrown: '#8a5a2b',
  hairDarkBrown: '#5a3b1f',
  browDark: '#2b1a0e',
  browWarm: '#a8842a',
  denim: '#2a3f8f'
} as const

/** Painted grid width — 8 columns; height comes from rows.length (8). */
export const PIXEL_AVATAR_WIDTH = 8

export type PixelAvatarShape = 'circle' | 'square' | 'rectangle' | 'triangle'

export const PIXEL_AVATAR_SHAPES: readonly PixelAvatarShape[] = ['circle', 'square', 'rectangle', 'triangle']

export interface PixelAvatarDef {
  /** Stored on the user record (users.avatar text field). */
  id: string
  /** Shown under the avatar in the picker. */
  name: string
  shape: PixelAvatarShape
  /** Every colour used by `rows`, in first-used order. */
  palette: string[]
  /** One hex colour per horizontal pixel row, top to bottom. */
  rows: string[]
}

/** One painted horizontal bar of a rendered avatar (pixel-row + colour). */
export interface PixelAvatarBar {
  /** Row index, top to bottom. */
  y: number
  /** Inclusive first column. */
  from: number
  /** Inclusive last column. */
  to: number
  /** Fill colour (a hex from `rows`). */
  color: string
}

interface CharacterParts {
  hair: string
  brows: string
  eyes?: string
  outfit: string
  legs: string
  shoes?: string
  skin?: string
}

/**
 * Builds the 8-row strip from a character's parts:
 * hair · skin · eyebrows · eyes · jaw · outfit · legs · shoes.
 * Defaults: blue Friends eyes, black shoes, the shared skin tone.
 */
function characterRows(parts: CharacterParts): string[] {
  const skin = parts.skin ?? PIXEL_AVATAR_INK.skin
  return [
    parts.hair,
    skin,
    parts.brows,
    parts.eyes ?? FRIENDS_PALETTE.blue,
    skin,
    parts.outfit,
    parts.legs,
    parts.shoes ?? PIXEL_AVATAR_INK.black
  ]
}

/**
 * The six Friends characters. Each is one entry — shape + palette + rows.
 * Shape and outfit colour vary so no two tiles read the same at a glance.
 */
export const PIXEL_AVATARS: readonly PixelAvatarDef[] = [
  {
    id: 'friends-monica',
    name: 'Monica',
    shape: 'square',
    palette: [PIXEL_AVATAR_INK.black, PIXEL_AVATAR_INK.skin, FRIENDS_PALETTE.blue, FRIENDS_PALETTE.red],
    rows: characterRows({
      hair: PIXEL_AVATAR_INK.black,
      brows: PIXEL_AVATAR_INK.black,
      outfit: FRIENDS_PALETTE.red,
      legs: PIXEL_AVATAR_INK.skin
    })
  },
  {
    id: 'friends-rachel',
    name: 'Rachel',
    shape: 'circle',
    palette: [PIXEL_AVATAR_INK.hairBrown, PIXEL_AVATAR_INK.skin, PIXEL_AVATAR_INK.browDark, FRIENDS_PALETTE.blue, FRIENDS_PALETTE.yellow, PIXEL_AVATAR_INK.denim, PIXEL_AVATAR_INK.black],
    rows: characterRows({
      hair: PIXEL_AVATAR_INK.hairBrown,
      brows: PIXEL_AVATAR_INK.browDark,
      outfit: FRIENDS_PALETTE.yellow,
      legs: PIXEL_AVATAR_INK.denim
    })
  },
  {
    id: 'friends-ross',
    name: 'Ross',
    shape: 'rectangle',
    palette: [PIXEL_AVATAR_INK.hairChestnut, PIXEL_AVATAR_INK.skin, PIXEL_AVATAR_INK.browDark, FRIENDS_PALETTE.blue, PIXEL_AVATAR_INK.denim, PIXEL_AVATAR_INK.black],
    rows: characterRows({
      hair: PIXEL_AVATAR_INK.hairChestnut,
      brows: PIXEL_AVATAR_INK.browDark,
      outfit: FRIENDS_PALETTE.blue,
      legs: PIXEL_AVATAR_INK.denim
    })
  },
  {
    id: 'friends-chandler',
    name: 'Chandler',
    shape: 'triangle',
    palette: [PIXEL_AVATAR_INK.hairDarkBrown, PIXEL_AVATAR_INK.skin, PIXEL_AVATAR_INK.browDark, FRIENDS_PALETTE.blue, FRIENDS_PALETTE.yellow, PIXEL_AVATAR_INK.denim, PIXEL_AVATAR_INK.black],
    rows: characterRows({
      hair: PIXEL_AVATAR_INK.hairDarkBrown,
      brows: PIXEL_AVATAR_INK.browDark,
      outfit: FRIENDS_PALETTE.yellow,
      legs: PIXEL_AVATAR_INK.denim
    })
  },
  {
    id: 'friends-joey',
    name: 'Joey',
    shape: 'square',
    palette: [PIXEL_AVATAR_INK.black, PIXEL_AVATAR_INK.skin, FRIENDS_PALETTE.blue, FRIENDS_PALETTE.red, PIXEL_AVATAR_INK.denim],
    rows: characterRows({
      hair: PIXEL_AVATAR_INK.black,
      brows: PIXEL_AVATAR_INK.black,
      outfit: FRIENDS_PALETTE.red,
      legs: PIXEL_AVATAR_INK.denim
    })
  },
  {
    id: 'friends-phoebe',
    name: 'Phoebe',
    shape: 'circle',
    palette: [FRIENDS_PALETTE.yellow, PIXEL_AVATAR_INK.skin, PIXEL_AVATAR_INK.browWarm, FRIENDS_PALETTE.blue, FRIENDS_PALETTE.red, PIXEL_AVATAR_INK.black],
    rows: characterRows({
      hair: FRIENDS_PALETTE.yellow,
      brows: PIXEL_AVATAR_INK.browWarm,
      outfit: FRIENDS_PALETTE.red,
      legs: PIXEL_AVATAR_INK.skin
    })
  }
]

/** Every avatar id, in catalogue order. */
export const PIXEL_AVATAR_IDS: readonly string[] = PIXEL_AVATARS.map(avatar => avatar.id)

/** Looks an avatar up by id; null for unknown / empty ids. */
export function findPixelAvatar(id: unknown): PixelAvatarDef | null {
  if (typeof id !== 'string') return null
  const wanted = id.trim()
  if (!wanted) return null
  return PIXEL_AVATARS.find(avatar => avatar.id === wanted) ?? null
}

/** True when the value is a known avatar id. */
export function isPixelAvatarId(value: unknown): boolean {
  return findPixelAvatar(value) !== null
}

/**
 * Normalises anything stored on a user record to a usable avatar id:
 * a known id stays, anything else (empty, a legacy uploaded filename, junk)
 * becomes '' — the UI then falls back to the player's initials.
 */
export function normalisePixelAvatarId(value: unknown): string {
  return findPixelAvatar(value)?.id ?? ''
}

/** True when the pixel at (x, y) is inside the shape's silhouette. */
function insideShape(shape: PixelAvatarShape, x: number, y: number, width: number, height: number): boolean {
  if (x < 0 || x >= width || y < 0 || y >= height) return false
  const dx = x + 0.5 - width / 2
  switch (shape) {
    case 'square':
      return true
    case 'rectangle':
      // 8 wide × 6 tall — the top and bottom rows are clipped.
      return height >= 4 ? y >= 1 && y <= height - 2 : true
    case 'circle': {
      const dy = y + 0.5 - height / 2
      const radius = Math.min(width, height) / 2
      return dx * dx + dy * dy <= radius * radius
    }
    case 'triangle': {
      // Stepped pyramid: each row is wider than the one above it.
      const halfWidth = ((y + 1) * (width / 2)) / height
      return Math.abs(dx) <= halfWidth
    }
    default:
      return false
  }
}

/**
 * The horizontal bars that paint one avatar: for every row the shape covers,
 * the inclusive column span plus that row's colour.
 *
 * Rows are drawn as a single run because every shape mask is contiguous per
 * row — PixelAvatar.vue renders one SVG <rect> per bar.
 */
export function pixelAvatarBars(avatar: PixelAvatarDef): PixelAvatarBar[] {
  const width = PIXEL_AVATAR_WIDTH
  const height = avatar.rows.length
  const bars: PixelAvatarBar[] = []

  for (let y = 0; y < height; y++) {
    let from = -1
    let to = -1
    for (let x = 0; x < width; x++) {
      if (!insideShape(avatar.shape, x, y, width, height)) continue
      if (from === -1) from = x
      to = x
    }
    if (from !== -1) bars.push({ y, from, to, color: avatar.rows[y]! })
  }

  return bars
}
