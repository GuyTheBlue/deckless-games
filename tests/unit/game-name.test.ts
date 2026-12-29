/**
 * Game name — the optional custom name a table gives a dealt game
 * (kanban:t_59282425@deckless-games).
 *
 * Covers the pure helpers, both engines, the session/result payloads, the
 * PocketBase record mapping and the resume round-trip.
 */
import { describe, expect, it } from 'vitest'
import { MAX_GAME_NAME, gameDisplayName, normaliseGameName } from '../../layers/trivia/app/utils/game-name'
import { createCardReadingSession, finishSession } from '../../layers/trivia/app/utils/card-reading'
import { createFreePlaySession } from '../../layers/trivia/app/utils/free-play'
import {
  cardReadingPayload,
  cardReadingResult,
  freePlayPayload,
  freePlayResult,
  resultRecordFromBody,
  resultSummaryFromRecord,
  resumeCardReading,
  resumeFreePlay,
  sessionRecordFromBody,
  sessionSummaryFromRecord
} from '../../layers/trivia/app/utils/session-records'
import type { Question } from '../../app/types/game'

function makeQuestions(count: number): Question[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `q${i + 1}`,
    question: `Question ${i + 1}?`,
    answer: `Answer ${i + 1}`,
    difficulty: 'easy' as const,
    type: 'open' as const,
    options: null,
    tags: ['friends'],
    color: '#4CAF50'
  }))
}

const BANK = makeQuestions(20)
const NOW = new Date('2026-12-28T16:00:00.000Z')
const META = { deckId: 'friends-6', deckName: 'Friends Trivia 6', difficulty: 'all' as const }

describe('game-name helpers', () => {
  it('cleans a name: trims, collapses whitespace, caps at MAX_GAME_NAME', () => {
    expect(normaliseGameName('  Sunday   Night  ')).toBe('Sunday Night')
    expect(normaliseGameName('x'.repeat(100))).toHaveLength(MAX_GAME_NAME)
    expect(normaliseGameName(undefined)).toBe('')
    expect(normaliseGameName(42)).toBe('')
  })

  it('falls back to the deck name when there is no custom name', () => {
    expect(gameDisplayName('Sunday Night', 'Friends Trivia 6')).toBe('Sunday Night')
    expect(gameDisplayName('', 'Friends Trivia 6')).toBe('Friends Trivia 6')
    expect(gameDisplayName('   ', 'Friends Trivia 6')).toBe('Friends Trivia 6')
    expect(gameDisplayName(null, 'Friends Trivia 6')).toBe('Friends Trivia 6')
  })
})

describe('engines store the name on the session', () => {
  it('One for One: createCardReadingSession keeps the cleaned name (empty when none)', () => {
    const named = createCardReadingSession(BANK, { name: '  Sunday   Night ', questionsPerCard: 2, turns: 2, now: NOW })
    expect(named.name).toBe('Sunday Night')

    const plain = createCardReadingSession(BANK, { questionsPerCard: 2, turns: 2, now: NOW })
    expect(plain.name).toBe('')
  })

  it('Free Play: createFreePlaySession keeps the cleaned name (empty when none)', () => {
    const named = createFreePlaySession(BANK, { name: 'Free Play Friday', questionsPerCard: 2, turns: 2, now: NOW })
    expect(named.name).toBe('Free Play Friday')

    const plain = createFreePlaySession(BANK, { questionsPerCard: 2, turns: 2, now: NOW })
    expect(plain.name).toBe('')
  })

  it('finishing the session keeps the name', () => {
    const session = createCardReadingSession(BANK, { name: 'Final Round', questionsPerCard: 1, turns: 1, now: NOW })
    expect(finishSession(session, NOW).name).toBe('Final Round')
  })
})

describe('session + result payloads carry the name', () => {
  it('One for One write payload and result row', () => {
    const session = createCardReadingSession(BANK, { name: 'Sunday Night', questionsPerCard: 2, turns: 2, now: NOW })
    expect(cardReadingPayload(session, META).name).toBe('Sunday Night')
    expect(cardReadingResult(session, META).name).toBe('Sunday Night')

    const plain = createCardReadingSession(BANK, { questionsPerCard: 2, turns: 2, now: NOW })
    expect(cardReadingPayload(plain, META).name).toBe('')
    expect(cardReadingResult(plain, META).name).toBe('')
  })

  it('Free Play write payload and result row', () => {
    const session = createFreePlaySession(BANK, { name: 'Free Play Friday', questionsPerCard: 2, turns: 2, now: NOW })
    expect(freePlayPayload(session, META).name).toBe('Free Play Friday')
    expect(freePlayResult(session, META).name).toBe('Free Play Friday')
  })
})

describe('record validation + summaries', () => {
  it('sessionRecordFromBody / resultRecordFromBody clean the name and default to empty', () => {
    const start = { started_at: '2026-12-28T16:00:00.000Z', finished_at: '2026-12-28T16:10:00.000Z' }
    expect(sessionRecordFromBody({ ...start, name: '  Sunday  Night ' })!.name).toBe('Sunday Night')
    expect(sessionRecordFromBody(start)!.name).toBe('')
    expect(resultRecordFromBody({ ...start, name: 'big   finale' })!.name).toBe('big finale')
    expect(resultRecordFromBody(start)!.name).toBe('')
  })

  it('summaries show the custom name, and fall back to the deck name when none was given', () => {
    const base = {
      id: 'ses000000000001',
      deck_name: 'Friends Trivia 6',
      game_type: 'one-for-one',
      status: 'playing',
      started_at: '2026-12-28 16:00:00.000Z',
      finished_at: '2026-12-28 16:10:00.000Z',
      players: [{ name: 'Alice', colour: '#F44336' }]
    }
    const named = sessionSummaryFromRecord({ ...base, name: 'Sunday Night' })!
    expect(named.name).toBe('Sunday Night')
    expect(named.deckName).toBe('Friends Trivia 6')

    const fallback = sessionSummaryFromRecord(base)!
    expect(fallback.name).toBe('Friends Trivia 6')

    const resultNamed = resultSummaryFromRecord({ ...base, name: 'Final Round' })!
    expect(resultNamed.name).toBe('Final Round')
    expect(resultNamed.deckName).toBe('Friends Trivia 6')

    const resultFallback = resultSummaryFromRecord(base)!
    expect(resultFallback.name).toBe('Friends Trivia 6')
    expect(resultFallback.deckName).toBe('Friends Trivia 6')
  })
})

describe('resume keeps the name', () => {
  /** Turn a payload into the shape PocketBase hands back (record created from the write body). */
  function recordFromPayload(payload: Record<string, unknown>, id = 'ses000000000001') {
    return { ...payload, id, owner: 'user0000000001', created: '', updated: '' }
  }

  it('resumeCardReading restores the custom name into the session + config', () => {
    const session = createCardReadingSession(BANK, {
      name: 'Sunday Night',
      questionsPerCard: 2,
      turns: 2,
      players: [{ name: 'Alice' }],
      now: NOW
    })
    const payload = cardReadingPayload(session, META)
    const record = recordFromPayload(sessionRecordFromBody(payload)!)
    const resumed = resumeCardReading(record, BANK)!
    expect(resumed).not.toBeNull()
    expect(resumed.session.name).toBe('Sunday Night')
    expect(resumed.config.name).toBe('Sunday Night')
  })

  it('resumeFreePlay restores the custom name into the session + config', () => {
    const session = createFreePlaySession(BANK, {
      name: 'Free Play Friday',
      questionsPerCard: 2,
      turns: 2,
      players: [{ name: 'Alice' }],
      now: NOW
    })
    const payload = freePlayPayload(session, META)
    const record = recordFromPayload(sessionRecordFromBody(payload)!)
    const resumed = resumeFreePlay(record, BANK)!
    expect(resumed).not.toBeNull()
    expect(resumed.session.name).toBe('Free Play Friday')
    expect(resumed.config.name).toBe('Free Play Friday')
  })

  it('a record with no name resumes with an empty name (display falls back to the deck)', () => {
    const session = createCardReadingSession(BANK, { questionsPerCard: 2, turns: 2, now: NOW })
    const record = recordFromPayload(sessionRecordFromBody(cardReadingPayload(session, META))!)
    expect(resumeCardReading(record, BANK)!.session.name).toBe('')
  })
})
