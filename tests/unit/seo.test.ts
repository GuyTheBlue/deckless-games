/**
 * SEO + social cards unit tests (kanban:t_9a32987c@deckless-games).
 *
 * Pure checks on the single source of truth in app/utils/seo.ts, plus the
 * generated 1200×630 Open Graph preview image on disk (PNG header parse — no
 * image library needed).
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  OG_IMAGE_HEIGHT,
  OG_IMAGE_PATH,
  OG_IMAGE_WIDTH,
  SEO_KEYWORDS,
  SEO_KEYWORDS_META,
  SITE_NAME,
  absoluteUrl,
  buildCleverDecksGameJsonLd,
  buildWebApplicationJsonLd,
  serializeJsonLd
} from '../../app/utils/seo'

const ORIGIN = 'https://deckless.example.test'

describe('seo — keywords', () => {
  it('carries the brief keywords and the deckless/joke long-tail terms', () => {
    const required = [
      'card games',
      'virtual card games',
      'trivia card games',
      'deckless card games',
      'retro games',
      'party games',
      'braai games',
      'trivia quiz'
    ]
    for (const keyword of required) {
      expect(SEO_KEYWORDS, `missing keyword: ${keyword}`).toContain(keyword)
    }
    expect(SEO_KEYWORDS_META).toContain('no lights needed card games')
    expect(SEO_KEYWORDS_META).toContain('card games for bad light')
    expect(SEO_KEYWORDS_META).toContain('card games for poor eyesight')
    expect(SEO_KEYWORDS_META).toBe(SEO_KEYWORDS.join(', '))
  })
})

describe('seo — URLs + JSON-LD serialisation', () => {
  it('joins origin and path without double slashes', () => {
    expect(absoluteUrl('https://a.test', '/game/clever-decks')).toBe('https://a.test/game/clever-decks')
    expect(absoluteUrl('https://a.test/', '/og/og-image.png')).toBe('https://a.test/og/og-image.png')
    expect(absoluteUrl('https://a.test', 'og/og-image.png')).toBe('https://a.test/og/og-image.png')
    expect(absoluteUrl('https://a.test', '/')).toBe('https://a.test/')
  })

  it('escapes "<" in inline JSON-LD so the script tag cannot be closed early', () => {
    const json = serializeJsonLd({ name: '</script><script>alert(1)</script>' })
    expect(json).not.toContain('</script>')
    expect(json).toContain('\\u003c/script>')
    expect(JSON.parse(json).name).toBe('</script><script>alert(1)</script>')
  })
})

describe('seo — WebApplication JSON-LD', () => {
  const ld = buildWebApplicationJsonLd(ORIGIN)

  it('has the schema.org WebApplication shape the brief asks for', () => {
    expect(ld['@context']).toBe('https://schema.org')
    expect(ld['@type']).toBe('WebApplication')
    expect(ld.name).toBe(SITE_NAME)
    expect(ld.url).toBe(`${ORIGIN}/`)
    expect(typeof ld.description).toBe('string')
    expect(ld.applicationCategory).toBe('GameApplication')
    expect(typeof ld.operatingSystem).toBe('string')
    expect(ld.offers).toEqual({ '@type': 'Offer', price: '0', priceCurrency: 'ZAR' })
    expect(ld.image).toBe(absoluteUrl(ORIGIN, OG_IMAGE_PATH))
    expect(ld.inLanguage).toBe('en-ZA')
  })

  it('is valid JSON once serialised', () => {
    expect(() => JSON.parse(serializeJsonLd(ld))).not.toThrow()
  })
})

describe('seo — Clever Decks Game JSON-LD', () => {
  const ld = buildCleverDecksGameJsonLd(ORIGIN)

  it('has the schema.org Game shape and points at the game route', () => {
    expect(ld['@context']).toBe('https://schema.org')
    expect(ld['@type']).toBe('Game')
    expect(ld.name).toBe('Clever Decks')
    expect(ld.url).toBe(`${ORIGIN}/game/clever-decks`)
    expect(ld.genre).toBe('Trivia')
    expect(ld.isAccessibleForFree).toBe(true)
    expect(ld.offers).toEqual({ '@type': 'Offer', price: '0', priceCurrency: 'ZAR' })
    expect(ld.partOf).toMatchObject({ '@type': 'WebApplication', name: SITE_NAME, url: `${ORIGIN}/` })
  })

  it('is valid JSON once serialised', () => {
    expect(() => JSON.parse(serializeJsonLd(ld))).not.toThrow()
  })
})

describe('seo — Open Graph preview image', () => {
  it('public/og/og-image.png exists and is a real 1200×630 PNG', () => {
    expect(OG_IMAGE_PATH).toBe('/og/og-image.png')
    const png = readFileSync(resolve(process.cwd(), 'public', OG_IMAGE_PATH.replace(/^\//, '')))

    // PNG magic number.
    expect(png.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    // IHDR chunk starts at byte 8: length(4) + "IHDR"(4) + width(4) + height(4).
    expect(png.subarray(12, 16).toString('ascii')).toBe('IHDR')
    expect(png.readUInt32BE(16)).toBe(OG_IMAGE_WIDTH)
    expect(png.readUInt32BE(20)).toBe(OG_IMAGE_HEIGHT)
    expect([OG_IMAGE_WIDTH, OG_IMAGE_HEIGHT]).toEqual([1200, 630])
    // More than just a flat background: the card has several colours painted.
    expect(png.length).toBeGreaterThan(5000)
  })
})
