#!/usr/bin/env node
/**
 * Retro 8-bit Open Graph preview image generator — zero dependencies (node:zlib only).
 *
 * Draws the 1200×630 social card for Deckless Card Bored Games
 * (kanban:t_9a32987c@deckless-games): pixel glasses logo, two-line pixel title,
 * the strapline, scanline background and a cyan arcade frame.
 *
 *   node scripts/generate-og-image.mjs
 *
 * Outputs public/og/og-image.png (referenced by app/utils/seo.ts OG_IMAGE_PATH).
 */
import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

const W = 1200
const H = 630

// NES-style palette (kept in step with app/assets/css/main.css @theme tokens).
const BLACK = [0x0b, 0x0b, 0x1a]
const STRIPE = [0x11, 0x16, 0x33]
const BLUE = [0x0b, 0x1f, 0x6b]
const CYAN = [0x35, 0xe0, 0xff]
const YELLOW = [0xff, 0xd9, 0x3d]
const WHITE = [0xf4, 0xf4, 0xf4]

/** 14×7 pixel glasses mark — mirrors layers/core/app/components/PixelGlasses.vue. */
const GLASSES_ROWS = [
  'KKKKKK..KKKKKK',
  'KBBBBK..KBBBBK',
  'KBBBBK..KBBBBK',
  'KBWBBKKKKBWBBK',
  'KBBBBK..KBBBBK',
  'KBBBBK..KBBBBK',
  '.KKKK....KKKK.'
]
const GLASSES_COLOUR = { K: YELLOW, B: BLUE, W: WHITE }

/** 5×7 pixel bitmap font — uppercase A-Z, digits and the punctuation the card uses. */
const FONT = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  C: ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.###.'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '#####'],
  J: ['..###', '...#.', '...#.', '...#.', '...#.', '#..#.', '.##..'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  N: ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  0: ['.###.', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###.'],
  1: ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  2: ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  3: ['####.', '....#', '....#', '.###.', '....#', '....#', '####.'],
  4: ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  5: ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  6: ['..##.', '.#...', '#....', '####.', '#...#', '#...#', '.###.'],
  7: ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'],
  8: ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  9: ['.###.', '#...#', '#...#', '.####', '....#', '...#.', '.##..'],
  "'": ['..#..', '..#..', '.....', '.....', '.....', '.....', '.....'],
  '?': ['.###.', '#...#', '....#', '...#.', '..#..', '.....', '..#..'],
  '!': ['..#..', '..#..', '..#..', '..#..', '..#..', '.....', '..#..'],
  '.': ['.....', '.....', '.....', '.....', '.....', '.....', '..#..'],
  ',': ['.....', '.....', '.....', '.....', '.....', '..#..', '.#...'],
  '-': ['.....', '.....', '.....', '.###.', '.....', '.....', '.....'],
  ':': ['.....', '..#..', '.....', '.....', '.....', '..#..', '.....'],
  '>': ['.#...', '..#..', '...#.', '....#', '...#.', '..#..', '.#...'],
  '/': ['....#', '...#.', '...#.', '..#..', '.#...', '.#...', '#....'],
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....']
}

// --- canvas helpers ---------------------------------------------------------

const canvas = {
  buf: Buffer.alloc(W * H * 4),
  fillRect(x, y, rw, rh, [r, g, b]) {
    const x0 = Math.max(0, Math.round(x))
    const y0 = Math.max(0, Math.round(y))
    const x1 = Math.min(W, Math.round(x + rw))
    const y1 = Math.min(H, Math.round(y + rh))
    for (let yy = y0; yy < y1; yy++) {
      for (let xx = x0; xx < x1; xx++) {
        const o = (yy * W + xx) * 4
        this.buf[o] = r
        this.buf[o + 1] = g
        this.buf[o + 2] = b
        this.buf[o + 3] = 0xff
      }
    }
  }
}

// --- drawing ----------------------------------------------------------------

function textWidth(text, scale) {
  return (text.length * 6 - 1) * scale
}

function drawText(text, x, y, scale, colour, options = {}) {
  const { shadow = null, dx = scale, dy = scale, align = 'left' } = options
  const upper = text.toUpperCase()
  const width = textWidth(upper, scale)
  let startX = x
  if (align === 'center') startX = Math.round(x - width / 2)
  else if (align === 'right') startX = Math.round(x - width)

  const paint = (ox, oy, col) => {
    let cx = ox
    for (const ch of upper) {
      const glyph = FONT[ch]
      if (!glyph) throw new Error(`[og] no pixel glyph for ${JSON.stringify(ch)}`)
      for (let r = 0; r < 7; r++) {
        for (let c = 0; c < 5; c++) {
          if (glyph[r][c] === '#') canvas.fillRect(cx + c * scale, oy + r * scale, scale, scale, col)
        }
      }
      cx += 6 * scale
    }
  }

  if (shadow) paint(startX + dx, y + dy, shadow)
  paint(startX, y, colour)
  return width
}

function drawGlasses(x, y, scale) {
  for (let r = 0; r < GLASSES_ROWS.length; r++) {
    for (let c = 0; c < GLASSES_ROWS[r].length; c++) {
      const shade = GLASSES_ROWS[r][c]
      if (shade === '.') continue
      canvas.fillRect(x + c * scale, y + r * scale, scale, scale, GLASSES_COLOUR[shade])
    }
  }
}

function drawFrame(inset, thickness, colour) {
  canvas.fillRect(inset, inset, W - inset * 2, thickness, colour)
  canvas.fillRect(inset, H - inset - thickness, W - inset * 2, thickness, colour)
  canvas.fillRect(inset, inset, thickness, H - inset * 2, colour)
  canvas.fillRect(W - inset - thickness, inset, thickness, H - inset * 2, colour)
}

// --- compose the card -------------------------------------------------------

canvas.fillRect(0, 0, W, H, BLACK)
// Subtle CRT scanlines every 4 pixels.
for (let y = 0; y < H; y += 4) canvas.fillRect(0, y, W, 1, STRIPE)

drawFrame(18, 6, CYAN)
drawFrame(30, 2, BLUE)

drawText('> PRESS START', 64, 56, 3, CYAN)
drawText('GSQUARED', W - 64, 56, 3, YELLOW, { align: 'right' })

const GLASSES_SCALE = 20
const glassesW = GLASSES_ROWS[0].length * GLASSES_SCALE
drawGlasses(Math.round((W - glassesW) / 2), 100, GLASSES_SCALE)

const TITLE_SCALE = 9
drawText('DECKLESS CARD', W / 2, 286, TITLE_SCALE, WHITE, {
  align: 'center',
  shadow: CYAN,
  dx: 6,
  dy: 6
})
drawText('BORED GAMES', W / 2, 366, TITLE_SCALE, WHITE, {
  align: 'center',
  shadow: CYAN,
  dx: 6,
  dy: 6
})

drawText("CAN'T SEE? NO DECK? NO PROBLEM!", W / 2, 468, 4, YELLOW, {
  align: 'center',
  shadow: BLUE,
  dx: 3,
  dy: 3
})

drawText('> PRESS START', 64, 548, 4, CYAN)
drawText('G-SQUARED.CO.ZA', W - 64, 552, 3, WHITE, { align: 'right' })

// --- minimal PNG encoder (8-bit RGBA, filter 0) ------------------------------

const CRC_TABLE = (() => {
  const table = new Int32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c
  }
  return table
})()

function crc32(buf) {
  let crc = -1
  for (let i = 0; i < buf.length; i++) crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8)
  return (crc ^ -1) >>> 0
}

function chunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length, 0)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body), 0)
  return Buffer.concat([length, body, crc])
}

function encodePng(width, height, rgba) {
  const stride = width * 4
  const raw = Buffer.alloc((stride + 1) * height)
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0 // filter: None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride)
  }

  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // colour type: RGBA
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ])
}

// --- write ------------------------------------------------------------------

const outDir = resolve(ROOT, 'public/og')
mkdirSync(outDir, { recursive: true })
const png = encodePng(W, H, canvas.buf)
const outFile = resolve(outDir, 'og-image.png')
writeFileSync(outFile, png)
console.log(`[og] public/og/og-image.png ${W}x${H} ${png.length} bytes`)
