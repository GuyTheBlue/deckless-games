/**
 * Pixel avatar catalogue (kanban t_ab545d3b@deckless-games) — pure data + shape
 * mask tests. No Nuxt environment needed: everything here is plain functions.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  FRIENDS_PALETTE,
  PIXEL_AVATARS,
  PIXEL_AVATAR_IDS,
  PIXEL_AVATAR_SHAPES,
  PIXEL_AVATAR_WIDTH,
  findPixelAvatar,
  isPixelAvatarId,
  normalisePixelAvatarId,
  pixelAvatarBars
} from '../../layers/core/app/utils/pixel-avatars'

const HEX = /^#[0-9a-fA-F]{6}$/

describe('avatar catalogue data', () => {
  it('ships the 6 Friends characters with unique ids', () => {
    expect(PIXEL_AVATARS).toHaveLength(6)
    expect(PIXEL_AVATARS.map(avatar => avatar.name)).toEqual([
      'Monica',
      'Rachel',
      'Ross',
      'Chandler',
      'Joey',
      'Phoebe'
    ])
    expect(new Set(PIXEL_AVATAR_IDS).size).toBe(6)
    expect(PIXEL_AVATAR_IDS).toEqual(PIXEL_AVATARS.map(avatar => avatar.id))
  })

  it('every avatar has 8 real hex rows and its palette matches them', () => {
    for (const avatar of PIXEL_AVATARS) {
      expect(avatar.rows, avatar.id).toHaveLength(8)
      for (const row of avatar.rows) {
        expect(row, `${avatar.id} row ${row}`).toMatch(HEX)
      }
      expect(avatar.palette.length, `${avatar.id} palette`).toBeGreaterThan(0)
      for (const colour of avatar.palette) expect(colour, `${avatar.id} palette colour`).toMatch(HEX)
      // Palette is the exact set of colours the rows use — no dead declarations.
      expect(new Set(avatar.palette), `${avatar.id} palette vs rows`).toEqual(new Set(avatar.rows))
    }
  })

  it('uses the Friends logo triad and all four base shapes', () => {
    expect(FRIENDS_PALETTE).toEqual({ red: '#E53935', blue: '#1E88E5', yellow: '#FDD835' })

    const everyColour = new Set(PIXEL_AVATARS.flatMap(avatar => avatar.rows))
    expect(everyColour.has(FRIENDS_PALETTE.red)).toBe(true)
    expect(everyColour.has(FRIENDS_PALETTE.blue)).toBe(true)
    expect(everyColour.has(FRIENDS_PALETTE.yellow)).toBe(true)

    const shapes = new Set(PIXEL_AVATARS.map(avatar => avatar.shape))
    expect(shapes).toEqual(new Set(PIXEL_AVATAR_SHAPES))
  })

  it('the migration hardcodes the same avatar ids it cleans against', () => {
    const migration = readFileSync(
      resolve(process.cwd(), 'pocketbase/pb_migrations/1798600000_users_avatar_pixel_id.js'),
      'utf-8'
    )
    for (const id of PIXEL_AVATAR_IDS) {
      expect(migration, `${id} missing from the migration`).toContain(`"${id}"`)
    }
    const listed = [...migration.matchAll(/"(friends-[a-z]+)"/g)].map(match => match[1])
    expect(new Set(listed)).toEqual(new Set(PIXEL_AVATAR_IDS))
  })
})

describe('findPixelAvatar / isPixelAvatarId / normalisePixelAvatarId', () => {
  it('looks an avatar up by id and trims whitespace', () => {
    expect(findPixelAvatar('friends-monica')?.name).toBe('Monica')
    expect(findPixelAvatar('  friends-joey  ')?.id).toBe('friends-joey')
  })

  it('returns null for unknown, empty and non-string values', () => {
    expect(findPixelAvatar('friends-nobody')).toBeNull()
    expect(findPixelAvatar('')).toBeNull()
    expect(findPixelAvatar(null)).toBeNull()
    expect(findPixelAvatar(undefined)).toBeNull()
    expect(findPixelAvatar(42)).toBeNull()
    expect(findPixelAvatar({ id: 'friends-monica' })).toBeNull()
  })

  it('isPixelAvatarId is true only for catalogue ids', () => {
    expect(isPixelAvatarId('friends-phoebe')).toBe(true)
    expect(isPixelAvatarId('friends-nobody')).toBe(false)
    expect(isPixelAvatarId('avatar_abc.png')).toBe(false)
    expect(isPixelAvatarId('')).toBe(false)
  })

  it('normalises legacy upload filenames and junk to an empty avatar', () => {
    expect(normalisePixelAvatarId('friends-ross')).toBe('friends-ross')
    expect(normalisePixelAvatarId(' avatar_abc.png ')).toBe('')
    expect(normalisePixelAvatarId('')).toBe('')
    expect(normalisePixelAvatarId(undefined)).toBe('')
    expect(normalisePixelAvatarId(null)).toBe('')
  })
})

describe('pixelAvatarBars — base shape masks', () => {
  const barsFor = (shape: string) => {
    const avatar = PIXEL_AVATARS.find(entry => entry.shape === shape)
    if (!avatar) throw new Error(`no avatar with shape ${shape}`)
    return { avatar, bars: pixelAvatarBars(avatar) }
  }

  it('never paints outside the 8-column grid or below the last row', () => {
    for (const avatar of PIXEL_AVATARS) {
      for (const bar of pixelAvatarBars(avatar)) {
        expect(bar.from).toBeGreaterThanOrEqual(0)
        expect(bar.to).toBeLessThanOrEqual(PIXEL_AVATAR_WIDTH - 1)
        expect(bar.to).toBeGreaterThanOrEqual(bar.from)
        expect(bar.y).toBeGreaterThanOrEqual(0)
        expect(bar.y).toBeLessThan(avatar.rows.length)
        expect(bar.color).toBe(avatar.rows[bar.y])
      }
    }
  })

  it('square fills every column of every row', () => {
    const { avatar, bars } = barsFor('square')
    expect(bars).toHaveLength(avatar.rows.length)
    for (const bar of bars) {
      expect(bar.from).toBe(0)
      expect(bar.to).toBe(PIXEL_AVATAR_WIDTH - 1)
    }
  })

  it('rectangle clips the top and bottom rows (wider than tall)', () => {
    const { bars } = barsFor('rectangle')
    expect(bars).toHaveLength(6)
    expect(bars[0]!.y).toBe(1)
    expect(bars[bars.length - 1]!.y).toBe(6)
    for (const bar of bars) {
      expect(bar.from).toBe(0)
      expect(bar.to).toBe(PIXEL_AVATAR_WIDTH - 1)
    }
  })

  it('circle narrows at the top and the bottom (round silhouette)', () => {
    const { avatar, bars } = barsFor('circle')
    expect(bars).toHaveLength(avatar.rows.length)
    const width = (index: number) => bars[index]!.to - bars[index]!.from + 1
    expect(width(0)).toBeLessThan(width(Math.floor(bars.length / 2)))
    expect(width(bars.length - 1)).toBeLessThan(width(Math.floor(bars.length / 2)))
    expect(width(0)).toBe(width(bars.length - 1))
    expect(bars[0]!.from).toBeGreaterThan(0)
  })

  it('triangle widens row by row (stepped pyramid)', () => {
    const { avatar, bars } = barsFor('triangle')
    expect(bars).toHaveLength(avatar.rows.length)
    const widths = bars.map(bar => bar.to - bar.from + 1)
    for (let i = 1; i < widths.length; i++) {
      expect(widths[i]!).toBeGreaterThanOrEqual(widths[i - 1]!)
    }
    expect(widths[0]).toBeLessThan(widths[widths.length - 1]!)
    expect(bars[bars.length - 1]!.from).toBe(0)
    expect(bars[bars.length - 1]!.to).toBe(PIXEL_AVATAR_WIDTH - 1)
  })

  it('every shape covers fewer than the full 64-cell square (except square itself)', () => {
    const cells = (shape: string) => {
      const avatar = PIXEL_AVATARS.find(entry => entry.shape === shape)!
      return pixelAvatarBars(avatar).reduce((total, bar) => total + (bar.to - bar.from + 1), 0)
    }
    expect(cells('square')).toBe(PIXEL_AVATAR_WIDTH * 8)
    expect(cells('circle')).toBeLessThan(64)
    expect(cells('rectangle')).toBeLessThan(64)
    expect(cells('triangle')).toBeLessThan(64)
  })
})
