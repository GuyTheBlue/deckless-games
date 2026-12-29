#!/usr/bin/env node
/**
 * XLSX -> question bank parser (no third-party packages).
 *
 * Reads a trivia workbook (.xlsx = a ZIP of SpreadsheetML XML parts) and writes
 * the deckless-games question-bank JSON (`data/<pack>-questions.json`). Built with
 * only node:fs and node:zlib so it runs anywhere Node runs — no xlsx library,
 * no unzip binary.
 *
 * Workbook sheet "Questions" — data starts at row 9, columns:
 *   B  season (number)            C  episode number (number)
 *   D  episode code (S01E01)      E  episode title
 *   F  question number            G  question type ("Multiple Choice" | "Short Answer")
 *   H  question                   I-L  options A-D (multiple choice only)
 *   M  answer ("B) Paul" / "C: $7,000" / plain text for short answers)
 *
 * Output question shape (see app/types/game.ts):
 *   { id, question, answer, difficulty, type, options, tags, color }
 *   - id: `<pack>-001` ... sequential
 *   - type: "multiple-choice" | "open"
 *   - options: 4 strings for MC (canonical option text, answer resolved from
 *     the option letter / matched option so the answer is always one of the
 *     options); null for open questions
 *   - answer: MC -> the option text (the "B) " letter prefix is stripped);
 *     open -> the cell text (booleans as True/False, numbers formatted by the
 *     cell's own number format, e.g. currency)
 *   - tags: [pack, <pack>-s{season}, <pack>-s{season}e{episode}, <episode-title
 *     slug>, "multiple-choice" | "open"] — the two episode-level tags are
 *     IDENTIFICATION tags (kept for display/grouping), NOT filter categories;
 *     the standing filter vocabulary is pack / season / topic / genre / theme /
 *     difficulty / format (see docs/pocketbase-schema.md §5)
 *   - season_number / episode_number / episode_name: display-only coordinates
 *     carried alongside the tags
 *   - difficulty: the sheet has no difficulty column — every question is
 *     written with "medium" (the shared Question type requires the field and
 *     the importer treats a missing one the same way)
 *   - color: "" — the app falls back to its default card colour
 *
 * Data quirks handled on purpose:
 *   - one short-answer row (S06E11 Q4) has an empty answer cell; its answer
 *     text sits in column L — recovered from the option cell when M is empty
 *   - two rows are True/False with a boolean answer cell -> "True" / "False"
 *   - numeric option/answer cells carry a number format (currency etc.), e.g.
 *     `C) $7,000` -> option "7000" with format `"$"#,##0` -> "$7,000"
 *   - a fractional answer stored in a General-format cell (e.g. 0.97) on a
 *     question asking for a percentage reads as "97%" (Excel's percent format
 *     was not applied to the cell, so the raw fraction is the only clue)
 *
 * Usage:
 *   node scripts/parse-xlsx-questions.mjs \
 *     --xlsx "/path/to/workbook.xlsx" --pack friends --out data/friends-questions.json
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { inflateRawSync } from 'node:zlib'

/* -------------------------------------------------------------------- args */

const argv = process.argv.slice(2)

function opt(name, fallback) {
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === `--${name}`) {
      const next = argv[i + 1]
      return next && !next.startsWith('--') ? next : fallback
    }
    if (a.startsWith(`--${name}=`)) return a.slice(name.length + 3)
  }
  return fallback
}

const XLSX_PATH = opt('xlsx', '')
const PACK = String(opt('pack', 'friends')).trim().toLowerCase()
const OUT_PATH = opt('out', `data/${PACK}-questions.json`)
const SHEET_NAME = opt('sheet', 'Questions')
/** First spreadsheet row holding a question (rows 1-8 are title/header/summary). */
const FIRST_ROW = Number(opt('first-row', '9'))

if (!XLSX_PATH) {
  console.error('Usage: node scripts/parse-xlsx-questions.mjs --xlsx <file.xlsx> [--pack friends] [--out data/friends-questions.json]')
  process.exit(1)
}

/* --------------------------------------------------------------- zip reader */

/** Minimal ZIP reader: central directory -> entries, method 0 (stored) or 8 (deflate). */
function openZip(file) {
  const buf = readFileSync(file)
  let eocd = -1
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) throw new Error(`${file}: not a ZIP/xlsx (end-of-central-directory not found)`)

  const count = buf.readUInt16LE(eocd + 10)
  let offset = buf.readUInt32LE(eocd + 16)
  const entries = new Map()

  for (let i = 0; i < count; i += 1) {
    if (buf.readUInt32LE(offset) !== 0x02014b50) throw new Error(`${file}: broken central directory at ${offset}`)
    const method = buf.readUInt16LE(offset + 10)
    const compressedSize = buf.readUInt32LE(offset + 20)
    const nameLen = buf.readUInt16LE(offset + 28)
    const extraLen = buf.readUInt16LE(offset + 30)
    const commentLen = buf.readUInt16LE(offset + 32)
    const localOffset = buf.readUInt32LE(offset + 42)
    const name = buf.toString('utf8', offset + 46, offset + 46 + nameLen)
    entries.set(name, { method, compressedSize, localOffset })
    offset += 46 + nameLen + extraLen + commentLen
  }

  return function readEntry(name) {
    const entry = entries.get(name)
    if (!entry) throw new Error(`${file}: missing zip entry ${name}`)
    const lh = entry.localOffset
    if (buf.readUInt32LE(lh) !== 0x04034b50) throw new Error(`${file}: bad local header for ${name}`)
    const nameLen = buf.readUInt16LE(lh + 26)
    const extraLen = buf.readUInt16LE(lh + 28)
    const start = lh + 30 + nameLen + extraLen
    const data = buf.subarray(start, start + entry.compressedSize)
    if (entry.method === 0) return data.toString('utf8')
    if (entry.method === 8) return inflateRawSync(data).toString('utf8')
    throw new Error(`${file}: unsupported zip compression method ${entry.method} for ${name}`)
  }
}

/* --------------------------------------------------------------- xml helpers */

const XML_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

function decodeXml(text) {
  return String(text).replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (match, entity) => {
    if (entity[0] === '#') {
      const code = entity[1] === 'x' || entity[1] === 'X'
        ? Number.parseInt(entity.slice(2), 16)
        : Number.parseInt(entity.slice(1), 10)
      return Number.isFinite(code) ? String.fromCodePoint(code) : match
    }
    return XML_ENTITIES[entity] ?? match
  })
}

function attr(tag, name) {
  const match = new RegExp(`\\b${name}="([^"]*)"`).exec(tag)
  return match ? decodeXml(match[1]) : undefined
}

/** Text of an <si> / <is> node: concatenated <t> runs (rich text aware). */
function textRuns(xml) {
  let out = ''
  for (const m of xml.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)) out += decodeXml(m[1])
  return out
}

function parseSharedStrings(xml) {
  if (!xml) return []
  return [...xml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map(m => textRuns(m[1]))
}

/** Built-in Excel number formats we might meet (custom ones come from styles.xml). */
const BUILTIN_NUMFMTS = {
  0: 'General', 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%',
  11: '0.00E+00', 49: '@'
}

function parseStyles(xml) {
  const custom = new Map()
  if (!xml) return { codeForStyle: () => 'General' }

  const numFmtsBlock = /<numFmts\b[^>]*>([\s\S]*?)<\/numFmts>/.exec(xml)
  if (numFmtsBlock) {
    for (const m of numFmtsBlock[1].matchAll(/<numFmt\b[^>]*\/?>/g)) {
      const id = Number(attr(m[0], 'numFmtId'))
      const code = attr(m[0], 'formatCode')
      if (Number.isFinite(id) && code) custom.set(id, code)
    }
  }

  const xfsBlock = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(xml)
  const xfs = xfsBlock ? [...xfsBlock[1].matchAll(/<xf\b[^>]*\/?>/g)].map(m => Number(attr(m[0], 'numFmtId') ?? 0)) : []

  return {
    codeForStyle(styleIndex) {
      const fmtId = xfs[Number(styleIndex ?? 0)] ?? 0
      return custom.get(fmtId) ?? BUILTIN_NUMFMTS[fmtId] ?? 'General'
    }
  }
}

/** Render a raw numeric cell value using its Excel number format code. */
function formatNumber(raw, formatCode) {
  const num = Number(raw)
  if (!Number.isFinite(num)) return String(raw)
  const code = String(formatCode || 'General').replace(/\[[^\]]*]/g, '')

  const decimalsIn = pattern => {
    const dot = pattern.indexOf('.')
    if (dot < 0) return 0
    return (/^[0#]+/.exec(pattern.slice(dot + 1))?.[0] ?? '').length
  }
  const grouped = (value, decimals) => {
    const [whole, fraction] = Math.abs(value).toFixed(decimals).split('.')
    const withCommas = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
    return `${value < 0 ? '-' : ''}${withCommas}${fraction ? `.${fraction}` : ''}`
  }

  if (code.includes('%')) return `${grouped(num * 100, decimalsIn(code))}%`
  if (code.includes('$')) return `${num < 0 ? '-' : ''}$${grouped(Math.abs(num), decimalsIn(code))}`
  if (code === 'General' || code === '@') {
    return Number.isInteger(num) ? String(num) : String(Number(num.toFixed(10)))
  }
  if (/[0#]/.test(code)) return grouped(num, decimalsIn(code))
  return Number.isInteger(num) ? String(num) : String(num)
}

/* ----------------------------------------------------------- workbook reader */

const zip = openZip(XLSX_PATH)

// workbook.xml -> sheet name/r:id ; workbook.xml.rels -> r:id/target
const workbookXml = zip('xl/workbook.xml')
const relsXml = zip('xl/_rels/workbook.xml.rels')
const relTargets = new Map([...relsXml.matchAll(/<Relationship\b[^>]*\/?>/g)].map(m => [attr(m[0], 'Id'), attr(m[0], 'Target')]))
const sheets = [...workbookXml.matchAll(/<sheet\b[^>]*\/?>/g)].map(m => ({ name: attr(m[0], 'name'), rId: attr(m[0], 'r:id') }))
const sheet = sheets.find(s => s.name === SHEET_NAME) ?? sheets[0]
if (!sheet) throw new Error(`${XLSX_PATH}: no sheets in workbook`)
const sheetTarget = relTargets.get(sheet.rId)
if (!sheetTarget) throw new Error(`${XLSX_PATH}: sheet '${sheet.name}' has no relationship target`)
const sheetPath = sheetTarget.startsWith('/') ? sheetTarget.slice(1) : `xl/${sheetTarget.replace(/^\.\//, '')}`

const strings = parseSharedStrings(zip('xl/sharedStrings.xml'))
const styles = parseStyles(zip('xl/styles.xml'))
const sheetXml = zip(sheetPath)

/** One cell -> { value, kind } where kind is 'text' | 'number' | 'bool'. */
function readCell(cellXml, attrs) {
  const type = attr(attrs, 't')
  const style = attr(attrs, 's')
  const vMatch = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(cellXml)
  const raw = vMatch ? decodeXml(vMatch[1]) : undefined

  if (type === 's') return { kind: 'text', value: raw === undefined ? '' : (strings[Number(raw)] ?? '') }
  if (type === 'inlineStr') {
    const isMatch = /<is\b[^>]*>([\s\S]*?)<\/is>/.exec(cellXml)
    return { kind: 'text', value: isMatch ? textRuns(isMatch[1]) : '' }
  }
  if (type === 'str') return { kind: 'text', value: raw ?? '' }
  if (type === 'b') return { kind: 'bool', value: raw === '1' }
  if (type === 'e') return { kind: 'text', value: '' }
  if (raw === undefined || raw === '') return { kind: 'text', value: '' }
  return { kind: 'number', value: formatNumber(raw, styles.codeForStyle(style)), raw: Number(raw) }
}

const rows = []
for (const rowMatch of sheetXml.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/g)) {
  const rowNumber = Number(attr(`r ${rowMatch[1]}`, 'r'))
  if (!Number.isFinite(rowNumber) || rowNumber < FIRST_ROW) continue
  const cells = {}
  for (const cellMatch of rowMatch[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
    const attrs = cellMatch[1]
    const inner = cellMatch[2] ?? ''
    const col = (/^[A-Z]+/.exec(attr(attrs, 'r') ?? '') ?? [''])[0]
    if (!col) continue
    cells[col] = readCell(inner, attrs)
  }
  if (Object.keys(cells).length > 0) rows.push({ rowNumber, cells })
}

/* ------------------------------------------------------------ row -> question */

/** Episode-title slug used as the `name` tag: "The Pilot" → "the-pilot". */
const slugify = value => String(value)
  .normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/['’]/g, '')
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '')

const text = (cells, col) => {
  const cell = cells[col]
  if (!cell) return ''
  if (cell.kind === 'bool') return cell.value ? 'True' : 'False'
  return String(cell.value ?? '').trim()
}

const normaliseAnswer = value => String(value).toLowerCase().replace(/\s+/g, ' ').trim()

const questions = []
const warnings = []

rows.forEach(({ rowNumber, cells }) => {
  const id = `${PACK}-${String(questions.length + 1).padStart(3, '0')}`
  const seasonRaw = text(cells, 'B')
  const episodeRaw = text(cells, 'C')
  const episodeCode = text(cells, 'D').toUpperCase()
  const episodeTitle = text(cells, 'E')
  const qNumber = text(cells, 'F')
  const rawType = text(cells, 'G')
  const question = text(cells, 'H')

  if (!question) {
    warnings.push(`row ${rowNumber}: empty question — skipped`)
    return
  }

  const season = Number.parseInt(seasonRaw, 10)
  const episode = Number.parseInt(episodeRaw, 10)
  const codeMatch = /^S(\d+)E(\d+)$/.exec(episodeCode)
  const seasonNumber = Number.isFinite(season) ? season : (codeMatch ? Number(codeMatch[1]) : null)
  const episodeNumber = Number.isFinite(episode) ? episode : (codeMatch ? Number(codeMatch[2]) : null)

  const isMultipleChoice = /^multiple/i.test(rawType)
  const type = isMultipleChoice ? 'multiple-choice' : 'open'

  const rawOptions = ['I', 'J', 'K', 'L'].map(col => text(cells, col)).filter(Boolean)

  const answerCell = cells.M
  let answer = text(cells, 'M')
  let options = null

  if (isMultipleChoice) {
    options = ['I', 'J', 'K', 'L'].map(col => text(cells, col))
    if (options.some(o => !o)) {
      warnings.push(`row ${rowNumber} (${id}): multiple-choice option cell empty — skipped`)
      return
    }

    // "B) Paul" / "C: $7,000" -> letter prefix picks the option, and the
    // option text is the canonical answer (so the answer is always one of the
    // options, even when the sheet annotates it: "B) Paul (\"Paul the Wine Guy\")").
    const prefixed = /^([A-D])\s*[):.]\s*(.*)$/.exec(answer)
    if (prefixed) {
      const idx = prefixed[1].charCodeAt(0) - 'A'.charCodeAt(0)
      answer = options[idx] ?? prefixed[2].trim()
    } else {
      const matchIndex = options.findIndex(o => normaliseAnswer(o) === normaliseAnswer(answer))
      if (matchIndex >= 0) {
        answer = options[matchIndex]
      } else {
        warnings.push(`row ${rowNumber} (${id}): answer "${answer}" not found among options`)
      }
    }
  } else {
    // Short answer: answer cell should carry the text. A malformed sheet row
    // leaves M empty and parks the answer in an option column — recover it.
    if (!answer) {
      const salvage = [...rawOptions].reverse().find(o => o.replace(/[.,;:]/g, '').trim().length > 1)
      if (salvage) {
        answer = salvage
        warnings.push(`row ${rowNumber} (${id}): empty answer cell — recovered "${answer}" from option column`)
      }
    }
    if (!answer && answerCell?.kind === 'bool') answer = answerCell.value ? 'True' : 'False'

    // A General-format cell holding 0.97 on a question that asks for a
    // percentage is Excel's 97% without the percent number format applied:
    // turn the fraction back into "97%" instead of leaking the raw decimal.
    // Only short-answer cells are rewritten — a multiple-choice answer must
    // stay identical to the option text it was resolved from.
    if (answerCell?.kind === 'number' && !answer.endsWith('%') && /percentage|%/i.test(question)) {
      const fraction = answerCell.raw
      if (Number.isFinite(fraction) && fraction > 0 && fraction < 1) {
        answer = `${Number((fraction * 100).toFixed(2))}%`
      }
    }
  }

  if (!answer) {
    warnings.push(`row ${rowNumber} (${id}): empty answer — skipped`)
    return
  }

  const tags = [
    PACK,
    seasonNumber === null ? null : `${PACK}-s${seasonNumber}`,
    seasonNumber !== null && episodeNumber !== null ? `${PACK}-s${seasonNumber}e${episodeNumber}` : null,
    episodeTitle ? slugify(episodeTitle) : null,
    type
  ].filter(Boolean)

  questions.push({
    id,
    question,
    answer,
    difficulty: 'medium',
    type,
    options,
    tags,
    color: '',
    season_number: seasonNumber,
    episode_number: episodeNumber,
    episode_name: episodeTitle || null
  })

  // keep the parsed counts available for the summary below
  if (!Number.isFinite(season)) warnings.push(`row ${rowNumber} (${id}): no season number`)
  if (!episodeTitle) warnings.push(`row ${rowNumber} (${id}): no episode title`)
  if (!qNumber) warnings.push(`row ${rowNumber} (${id}): no question number`)
})

/* -------------------------------------------------------------------- write */

writeFileSync(OUT_PATH, `${JSON.stringify(questions, null, 2)}\n`, 'utf8')

const byType = questions.reduce((acc, q) => {
  acc[q.type] = (acc[q.type] ?? 0) + 1
  return acc
}, {})

console.log(`Parsed ${rows.length} data rows from "${sheet.name}" -> ${questions.length} questions`)
console.log(`  types: ${Object.entries(byType).map(([t, n]) => `${t}=${n}`).join(' ')}`)
console.log(`  episodes: ${new Set(questions.map(q => `${q.season_number}e${q.episode_number}`)).size} · seasons: ${new Set(questions.map(q => q.season_number)).size}`)
console.log(`  wrote ${OUT_PATH}`)
for (const warning of warnings) console.warn(`  ! ${warning}`)

if (warnings.some(w => w.includes('skipped'))) process.exit(1)
