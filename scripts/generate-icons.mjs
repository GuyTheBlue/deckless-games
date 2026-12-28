#!/usr/bin/env node
/**
 * Retro 8-bit PWA icon generator — zero dependencies (node:zlib only).
 *
 * Draws the glasses pixel mark on a 16x16 logical grid, scales it nearest-
 * neighbour to each icon size and writes real PNGs.
 *
 *   node scripts/generate-icons.mjs
 *
 * Outputs (public/icons/ — the `icon_base` in themes/[skin]/theme.json):
 *   icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon.png
 * plus public/favicon.svg.
 */
import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

// NES-style palette (kept in step with app/assets/css/main.css @theme tokens).
const BG = [0x0b, 0x1f, 0x6b]
const FRAME = [0x35, 0xe0, 0xff]
const MARK = [0xff, 0xd9, 0x3d]
const WHITE = [0xf4, 0xf4, 0xf4]

// 14x7 pixel glasses mark ("Deckless Card Bored Games" — the inside joke: trivia cards
// are too small to read around the braai). K = frame, B = lens, W = shine,
// '.' = background. Mirrors layers/core/app/components/PixelGlasses.vue.
const GLASSES_ROWS = [
  'KKKKKK..KKKKKK',
  'KBBBBK..KBBBBK',
  'KBBBBK..KBBBBK',
  'KBWBBKKKKBWBBK',
  'KBBBBK..KBBBBK',
  'KBBBBK..KBBBBK',
  '.KKKK....KKKK.'
]

const SHADE_COLOUR = { K: MARK, B: BG, W: WHITE }

const GRID = 16

/** 16x16 logical grid of RGB triples. */
function buildGrid({ frame }) {
  const grid = Array.from({ length: GRID }, () => Array.from({ length: GRID }, () => BG))

  if (frame) {
    for (let i = 0; i < GRID; i++) {
      grid[0][i] = FRAME
      grid[GRID - 1][i] = FRAME
      grid[i][0] = FRAME
      grid[i][GRID - 1] = FRAME
    }
  }

  const markW = GLASSES_ROWS[0].length
  const markH = GLASSES_ROWS.length
  const x0 = Math.floor((GRID - markW) / 2)
  const y0 = Math.floor((GRID - markH) / 2)

  for (let r = 0; r < markH; r++) {
    for (let c = 0; c < markW; c++) {
      const cell = GLASSES_ROWS[r][c]
      if (cell !== '.') grid[y0 + r][x0 + c] = SHADE_COLOUR[cell]
    }
  }

  return grid
}

/** Nearest-neighbour scale of the logical grid into an RGBA buffer. */
function rasterise(grid, size) {
  const rgba = Buffer.alloc(size * size * 4)
  for (let y = 0; y < size; y++) {
    const gy = Math.min(GRID - 1, Math.floor((y * GRID) / size))
    for (let x = 0; x < size; x++) {
      const gx = Math.min(GRID - 1, Math.floor((x * GRID) / size))
      const [r, g, b] = grid[gy][gx]
      const offset = (y * size + x) * 4
      rgba[offset] = r
      rgba[offset + 1] = g
      rgba[offset + 2] = b
      rgba[offset + 3] = 0xff
    }
  }
  return rgba
}

// --- minimal PNG encoder (8-bit RGBA, filter 0) -----------------------------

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

function encodePng(size, rgba) {
  const stride = size * 4
  const raw = Buffer.alloc((stride + 1) * size)
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0 // filter: None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride)
  }

  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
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

// --- favicon.svg: the same grid as 16 crisp rect runs -----------------------

function buildFaviconSvg() {
  const grid = buildGrid({ frame: true })
  const hex = (rgb) => `#${rgb.map(v => v.toString(16).padStart(2, '0')).join('')}`
  const rects = []
  for (let y = 0; y < GRID; y++) {
    let runStart = 0
    for (let x = 1; x <= GRID; x++) {
      const same = x < GRID && hex(grid[y][x]) === hex(grid[y][runStart])
      if (!same) {
        rects.push(`<rect x="${runStart}" y="${y}" width="${x - runStart}" height="1" fill="${hex(grid[y][runStart])}"/>`)
        runStart = x
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges" width="64" height="64">\n  <rect width="16" height="16" fill="${hex(BG)}"/>\n  ${rects.join('\n  ')}\n</svg>\n`
}

// --- write the set ----------------------------------------------------------

const iconsDir = resolve(ROOT, 'public/icons')
mkdirSync(iconsDir, { recursive: true })

const full = buildGrid({ frame: true })
const maskable = buildGrid({ frame: false })

const outputs = [
  ['public/icons/icon-192.png', 192, full],
  ['public/icons/icon-512.png', 512, full],
  ['public/icons/icon-maskable-512.png', 512, maskable],
  ['public/icons/apple-touch-icon.png', 180, full]
]

for (const [relPath, size, grid] of outputs) {
  const png = encodePng(size, rasterise(grid, size))
  writeFileSync(resolve(ROOT, relPath), png)
  console.log(`[icons] ${relPath} ${size}x${size} ${png.length} bytes`)
}

const svg = buildFaviconSvg()
writeFileSync(resolve(ROOT, 'public/favicon.svg'), svg)
console.log(`[icons] public/favicon.svg ${svg.length} bytes`)
