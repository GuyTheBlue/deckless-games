/**
 * session-records — the PocketBase game-session mapping, pure.
 *
 * Covers the three directions a session travels:
 *   live session → write payloads (create/patch + the game_results row)
 *   record (+ question bank) → a live session again (resume)
 *   request body → clean record fields (the server's validation)
 */
import { describe, expect, it } from 'vitest'
import type { Question } from '../../app/types/game'
import {
  createCardReadingSession,
  goToCard,
  pickQuestion,
  readerFor,
  revealAnswer,
  setMark
} from '../../layers/trivia/app/utils/card-reading'
import {
  createFreePlaySession,
  endTurn,
  freePlayFinish,
  freePlayGoToCard,
  goToQuestion,
  markQuestion,
  setAnswerer
} from '../../layers/trivia/app/utils/free-play'
import {
  cardReadingPayload,
  cardReadingResult,
  freePlayPayload,
  freePlayResult,
  isoDate,
  normaliseDifficulty,
  parseSessionSnapshot,
  resultRecordFromBody,
  resultSummaryFromRecord,
  resumeCardReading,
  resumeFreePlay,
  sessionGameType,
  sessionRecordFromBody,
  sessionSummaryFromRecord,
  snapshotFromFreePlaySession,
  snapshotFromGameSession
} from '../../layers/trivia/app/utils/session-records'
import { DEFAULT_GAME_CATEGORY, categoryForGameType } from '../../layers/trivia/app/utils/game-category'
import type { PbGameResultRecord, PbGameSessionRecord } from '../../layers/trivia/app/utils/session-records'

function seeded(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }
}

function makeQuestions(count: number): Question[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `friends-${String(i + 1).padStart(3, '0')}`,
    question: `Question ${i + 1}?`,
    answer: `Answer ${i + 1}`,
    difficulty: 'medium',
    type: 'open',
    options: null,
    tags: ['friends'],
    color: ''
  }))
}

const BANK = makeQuestions(40)
const NOW = new Date('2026-12-28T16:00:00Z')
const META = {
  deckId: 'friends-6',
  deckName: 'Friends Trivia 6',
  difficulty: 'all' as const,
  playerColours: ['#F44336', '#2196F3', '#4CAF50']
}

function cardReading() {
  return createCardReadingSession(BANK, {
    questionsPerCard: 3,
    turns: 3,
    players: [{ name: 'Alice' }, { name: 'Bob' }],
    colours: ['#F44336', '#2196F3', '#4CAF50'],
    slotTags: [['friends'], [], ['friends']],
    slotTitles: ['Season 1', '', 'Season 2'],
    readerMode: 'rotate',
    rng: seeded(7),
    now: NOW
  })
}

function freePlay() {
  return createFreePlaySession(BANK, {
    questionsPerCard: 3,
    turns: 2,
    players: [
      { name: 'Alice', colour: '#F44336' },
      { name: 'Bob', colour: '#2196F3' }
    ],
    colours: ['#F44336', '#2196F3', '#4CAF50'],
    slotTitles: ['Season 1', '', 'Season 2'],
    slotTags: [['friends'], [], []],
    playerOrder: 'ascending',
    rng: seeded(11),
    now: NOW
  })
}

/** A record as PocketBase would hold it (dates in PB's space-separated form, JSON round-tripped). */
function recordFromPayload(
  payload: ReturnType<typeof cardReadingPayload>,
  id = 'session00000001',
  deckRecordId = 'deck00000000001'
): PbGameSessionRecord {
  return {
    id,
    owner: 'user0000000001',
    ...JSON.parse(JSON.stringify(payload)),
    // PocketBase holds the resolved deck record id, not the client's reference
    deck: deckRecordId,
    started_at: payload.started_at.replace('T', ' '),
    finished_at: payload.finished_at ? payload.finished_at.replace('T', ' ') : '',
    created: '2026-12-28 16:00:00.000Z',
    updated: '2026-12-28 16:05:00.000Z'
  }
}

/* -------------------------------------------------------------------------- */

describe('snapshot — the deal', () => {
  it('freezes every card, its question ids, its faces and its marks', () => {
    let session = cardReading()
    session = pickQuestion(session, 1)
    session = revealAnswer(session, true)
    session = setMark(session, 'correct')

    const snapshot = snapshotFromGameSession(session)
    expect(snapshot.v).toBe(1)
    expect(snapshot.cards).toHaveLength(3)
    expect(snapshot.cards[0]!.questions.map(q => q.id)).toEqual(session.cards[0]!.questions.map(q => q.question.id))
    expect(snapshot.cards[0]!.pickedQuestionIndex).toBe(1)
    expect(snapshot.cards[0]!.questions[1]).toEqual({
      id: session.cards[0]!.questions[1]!.question.id,
      revealed: true,
      answerState: 'correct'
    })
    // untouched cards carry no verdict
    expect(snapshot.cards[1]!.pickedQuestionIndex).toBeNull()
    expect(snapshot.cards[1]!.questions.every(q => q.answerState === 'unanswered' && !q.revealed)).toBe(true)
  })

  it('keeps the answeredBy seat on a Free Play snapshot', () => {
    let session = freePlay()
    session = setAnswerer(session, 1)
    session = markQuestion(session, 'wrong')

    const snapshot = snapshotFromFreePlaySession(session)
    expect(snapshot.cards[0]!.questions[0]).toEqual({
      id: session.cards[0]!.questions[0]!.question.id,
      revealed: true,
      answerState: 'incorrect',
      answeredBy: 'player-2'
    })
    expect(snapshot.cards[0]!.pickedQuestionIndex).toBeNull()
  })

  it('parses a snapshot back (object or JSON string) and refuses anything malformed', () => {
    const snapshot = snapshotFromGameSession(cardReading())
    expect(parseSessionSnapshot(snapshot)).toEqual(snapshot)
    expect(parseSessionSnapshot(JSON.stringify(snapshot))).toEqual(snapshot)
    expect(parseSessionSnapshot(null)).toBeNull()
    expect(parseSessionSnapshot({ v: 2, cards: [] })).toBeNull()
    expect(parseSessionSnapshot({ v: 1, cards: 'nope' })).toBeNull()
    expect(parseSessionSnapshot({ v: 1, cards: [{ questions: [{ revealed: true }] }] })).toBeNull()
  })
})

/* -------------------------------------------------------------------------- */

describe('card-readingPayload — pointers, slot strip, seats', () => {
  it('maps the session onto the record fields (1-based pointers)', () => {
    let session = cardReading()
    session = goToCard(session, 1)
    session = pickQuestion(session, 2)
    session = revealAnswer(session, true)
    session = setMark(session, 'wrong')

    const payload = cardReadingPayload(session, META)
    expect(payload.game_type).toBe('one-for-one')
    expect(payload.category).toBe('clever-decks')
    expect(payload.status).toBe('playing')
    expect(payload.questions_per_card).toBe(3)
    expect(payload.turns_planned).toBe(3)
    expect(payload.difficulty).toBe('all')
    expect(payload.current_turn).toBe(2)
    expect(payload.current_question_index).toBe(3)
    // two seats, rotating reader: card 2 is read by seat 2 (Bob), answered by seat 1 (Alice)
    expect(payload.reader_index).toBe(2)
    expect(payload.answerer_index).toBe(1)
    expect(payload.reader_mode).toBe('rotate')
    expect(payload.player_order).toBe('default')

    expect(payload.slot_config).toEqual({
      colours: ['#F44336', '#2196F3', '#4CAF50'],
      slotTitles: ['Season 1', '', 'Season 2'],
      slotTags: [['friends'], [], ['friends']],
      answersPerCard: 'single'
    })
    expect(payload.players).toEqual([
      { name: 'Alice', colour: '#F44336' },
      { name: 'Bob', colour: '#2196F3' }
    ])
    expect(payload.deck).toBe('friends-6')
    expect(payload.deck_name).toBe('Friends Trivia 6')
    expect(payload.started_at).toBe(NOW.toISOString())
    expect(payload.finished_at).toBe('')

    expect(payload.state.cards).toHaveLength(3)
    expect(payload.state.cards[1]!.pickedQuestionIndex).toBe(2)
    expect(payload.state.cards[1]!.questions[2]!.answerState).toBe('incorrect')
  })

  it('writes status finished when the session is closed and honours an abandoned override', () => {
    const done = { ...cardReading(), status: 'finished' as const, finishedAt: '2026-12-28T16:30:00.000Z' }
    expect(cardReadingPayload(done, META).status).toBe('finished')
    expect(cardReadingPayload(done, META).finished_at).toBe('2026-12-28T16:30:00.000Z')
    expect(cardReadingPayload(done, META, 'abandoned').status).toBe('abandoned')
  })

  it('leaves the question pointer at 1 until a question is picked', () => {
    const payload = cardReadingPayload(cardReading(), META)
    expect(payload.current_turn).toBe(1)
    expect(payload.current_question_index).toBe(1)
    expect(payload.state.cards[0]!.pickedQuestionIndex).toBeNull()
  })
})

describe('freePlayPayload — the manual-turn game', () => {
  it('maps seats, order and the question in play', () => {
    let session = freePlay()
    session = freePlayGoToCard(session, 1)
    session = goToQuestion(session, 2)
    session = setAnswerer(session, 1)
    session = markQuestion(session, 'correct')

    const meta = { ...META, slotTags: [['friends'], [], []] }
    const payload = freePlayPayload(session, meta)
    expect(payload.game_type).toBe('free-play')
    expect(payload.category).toBe('clever-decks')
    expect(payload.current_turn).toBe(2)
    expect(payload.current_question_index).toBe(3)
    expect(payload.reader_index).toBe(1)
    expect(payload.answerer_index).toBe(2)
    expect(payload.player_order).toBe('ascending')
    // Free Play never rotates the reader automatically — the table taps who reads.
    expect(payload.reader_mode).toBe('stay')
    expect(payload.players).toEqual([
      { name: 'Alice', colour: '#F44336' },
      { name: 'Bob', colour: '#2196F3' }
    ])
    expect(payload.slot_config.slotTags).toEqual([['friends'], [], []])
    expect(payload.state.cards[1]!.questions[2]).toMatchObject({ answerState: 'correct', answeredBy: 'player-2' })
  })
})

/* -------------------------------------------------------------------------- */

describe('game_results payloads', () => {
  it('one for one: counts verdicts, turns played and per-seat tallies', () => {
    let session = cardReading() // 3 cards, 2 players, rotating reader → answerer is seat 2 on card 1, seat 1 on card 2
    session = pickQuestion(session, 0)
    session = setMark(session, 'correct') // card 1 → Bob
    session = goToCard(session, 1)
    session = pickQuestion(session, 1)
    session = setMark(session, 'wrong') // card 2 → Alice
    session = { ...session, status: 'finished', finishedAt: '2026-12-28T16:05:00.000Z' }

    const result = cardReadingResult(session, META)
    expect(result.game_type).toBe('one-for-one')
    expect(result.category).toBe('clever-decks')
    expect(result.correct).toBe(1)
    expect(result.wrong).toBe(1)
    expect(result.unanswered).toBe(1)
    expect(result.turns_played).toBe(2)
    expect(result.questions_played).toBe(2)
    expect(result.duration_seconds).toBe(300)
    expect(result.players).toEqual([
      { name: 'Alice', colour: '#F44336', asked: 1, correct: 0, wrong: 1 },
      { name: 'Bob', colour: '#2196F3', asked: 1, correct: 1, wrong: 0 }
    ])
  })

  it('free play: per-question counts and attribution follow who answered', () => {
    let session = freePlay() // 2 cards × 3 questions; the deal starts with seat 2 answering
    session = setAnswerer(session, 0)
    session = markQuestion(session, 'correct') // Alice, card 1 Q1
    session = goToQuestion(session, 1)
    session = setAnswerer(session, 1)
    session = markQuestion(session, 'wrong') // Bob, card 1 Q2
    session = freePlayFinish(session, new Date('2026-12-28T16:10:00.000Z'))

    const result = freePlayResult(session, META)
    expect(result.game_type).toBe('free-play')
    expect(result.questions_played).toBe(2)
    expect(result.correct).toBe(1)
    expect(result.wrong).toBe(1)
    expect(result.unanswered).toBe(4)
    expect(result.turns_played).toBe(1)
    expect(result.duration_seconds).toBe(600)
    expect(result.players).toEqual([
      { name: 'Alice', colour: '#F44336', asked: 1, correct: 1, wrong: 0 },
      { name: 'Bob', colour: '#2196F3', asked: 1, correct: 0, wrong: 1 }
    ])
  })
})

/* -------------------------------------------------------------------------- */

describe('resume — record + bank → a live session', () => {
  it('rebuilds a One for One game with its marks, pick and pointers intact', () => {
    let session = cardReading()
    session = goToCard(session, 1)
    session = pickQuestion(session, 2)
    session = revealAnswer(session, true)
    session = setMark(session, 'correct')
    session = goToCard(session, 0)
    session = pickQuestion(session, 0)
    session = setMark(session, 'wrong')
    session = goToCard(session, 1)

    const record = recordFromPayload(cardReadingPayload(session, META))
    const resumed = resumeCardReading(record, BANK)
    expect(resumed).not.toBeNull()
    const back = resumed!.session

    expect(back.id).toBe('session00000001')
    expect(back.status).toBe('playing')
    expect(back.currentIndex).toBe(1)
    expect(back.questionsPerCard).toBe(3)
    expect(back.turns).toBe(3)
    expect(back.colours).toEqual(['#F44336', '#2196F3', '#4CAF50'])
    expect(back.slotTitles).toEqual(['Season 1', '', 'Season 2'])
    expect(back.slotTags).toEqual([['friends'], [], ['friends']])
    expect(back.players.map(p => p.name)).toEqual(['Alice', 'Bob'])
    expect(back.readerMode).toBe('rotate')
    expect(back.readerIndex).toBe(0)

    // every card came back with the same question ids and the same marks
    expect(back.cards.map(card => card.questions.map(q => q.question.id)))
      .toEqual(session.cards.map(card => card.questions.map(q => q.question.id)))
    expect(back.cards[0]!.pickedQuestionIndex).toBe(0)
    expect(back.cards[0]!.questions[0]!.answerState).toBe('incorrect')
    expect(back.cards[1]!.pickedQuestionIndex).toBe(2)
    expect(back.cards[1]!.questions[2]!.answerState).toBe('correct')
    expect(back.cards[1]!.questions[2]!.revealed).toBe(true)
    expect(back.revealed).toBe(true)
    expect(back.score).toBe(1)

    expect(resumed!.config).toMatchObject({
      difficulty: 'all',
      questionsPerCard: 3,
      turns: 3,
      readerMode: 'rotate',
      players: [{ name: 'Alice' }, { name: 'Bob' }]
    })
    expect(resumed!.meta).toMatchObject({
      deckId: 'deck00000000001',
      deckName: 'Friends Trivia 6',
      difficulty: 'all'
    })
  })

  it('rebuilds a Free Play game with attribution, question index and answerer', () => {
    let session = freePlay()
    session = setAnswerer(session, 0)
    session = markQuestion(session, 'correct') // Alice
    session = goToQuestion(session, 1)
    session = setAnswerer(session, 1)
    session = markQuestion(session, 'correct') // Bob
    session = endTurn(session) // answerer walks on (ascending: Alice→Bob), questionIndex → 0
    session = goToQuestion(session, 2)

    const record = recordFromPayload(freePlayPayload(session, META))
    const back = resumeFreePlay(record, BANK)!.session

    expect(back.id).toBe('session00000001')
    expect(back.status).toBe('playing')
    expect(back.questionIndex).toBe(2)
    expect(back.playerOrder).toBe('ascending')
    expect(back.players.map(p => ({ name: p.name, colour: p.colour }))).toEqual([
      { name: 'Alice', colour: '#F44336' },
      { name: 'Bob', colour: '#2196F3' }
    ])
    expect(back.cards[0]!.questions[0]).toMatchObject({ answerState: 'correct', answeredBy: 'player-1', revealed: true })
    expect(back.cards[0]!.questions[1]).toMatchObject({ answerState: 'correct', answeredBy: 'player-2', revealed: true })
  })

  it('keeps the reader on the same seat after a resume (rotate inverts from the current turn)', () => {
    let session = cardReading() // 2 players, rotating reader
    session = goToCard(session, 1) // card 2 → seat 2 (Bob) reads
    const before = readerFor(session)!.name
    const record = recordFromPayload(cardReadingPayload(session, META))

    const back = resumeCardReading(record, BANK)!.session
    expect(readerFor(back)!.name).toBe(before)
    // the base seat (card 1's reader) is intact, so moving on keeps rotating correctly
    expect(readerFor(back, 0)!.name).toBe('Alice')
    expect(readerFor(back, 2)!.name).toBe('Alice')

    // 'stay' keeps one reader for the whole session
    const stay = { ...cardReading(), readerMode: 'stay' as const, readerIndex: 1 }
    const stayBack = resumeCardReading(recordFromPayload(cardReadingPayload(goToCard(stay, 2), META)), BANK)!.session
    expect(readerFor(stayBack, 2)!.name).toBe('Bob')
  })

  it('keeps a resumed session playable: continue marking and finish it', () => {
    let session = cardReading()
    session = pickQuestion(session, 0)
    const record = recordFromPayload(cardReadingPayload(session, META))
    const back = resumeCardReading(record, BANK)!.session

    const next = setMark(back, 'correct')
    expect(next.cards[0]!.questions[0]!.answerState).toBe('correct')
    const moving = goToCard(next, 1)
    expect(moving.currentIndex).toBe(1)
  })

  it('carries answers-per-card through the record and back (a multiple deck resumes as multiple)', () => {
    let session = { ...cardReading(), answersPerCard: 'multiple' as const }
    session = setMark(pickQuestion(session, 0), 'correct')
    session = setMark(pickQuestion(session, 1), 'correct')

    const payload = cardReadingPayload(session, META)
    expect(payload.slot_config.answersPerCard).toBe('multiple')

    const resumed = resumeCardReading(recordFromPayload(payload), BANK)!
    expect(resumed.session.answersPerCard).toBe('multiple')
    expect(resumed.config.answersPerCard).toBe('multiple')
    expect(resumed.session.cards[0]!.questions[0]!.answerState).toBe('correct')
    expect(resumed.session.cards[0]!.questions[1]!.answerState).toBe('correct')

    // The resumed session keeps marking every question on the card.
    const more = setMark(goToCard(resumed.session, 0), 'wrong')
    expect(more.cards[0]!.questions[0]!.answerState).toBe('correct')
    expect(more.cards[0]!.questions[1]!.answerState).toBe('incorrect')
  })

  it('treats an old record whose slot_config has no answersPerCard as one answer per card', () => {
    const record = recordFromPayload(cardReadingPayload(cardReading(), META))
    delete (record.slot_config as { answersPerCard?: unknown }).answersPerCard

    expect(resumeCardReading(record, BANK)!.session.answersPerCard).toBe('single')
  })

  it('freezes multiple answers per card for Free Play', () => {
    expect(freePlayPayload(freePlay(), META).slot_config.answersPerCard).toBe('multiple')
  })

  it('refuses a snapshot whose questions no longer exist in the bank', () => {
    const session = cardReading()
    const record = recordFromPayload(cardReadingPayload(session, META))
    const dealt = new Set(session.cards.flatMap(card => card.questions.map(q => q.question.id)))
    // The bank was replaced: none of the dealt questions exist any more.
    expect(resumeCardReading(record, BANK.filter(q => !dealt.has(q.id)))).toBeNull()
    // Even one missing question refuses the resume (no half a deal).
    const withoutOne = BANK.filter(q => q.id !== session.cards[0]!.questions[0]!.question.id)
    expect(resumeCardReading(record, withoutOne)).toBeNull()
    expect(resumeCardReading(record, BANK)).not.toBeNull()
  })

  it('refuses abandoned sessions, missing snapshots and unusable ids', () => {
    const record = recordFromPayload(cardReadingPayload(cardReading(), META))
    expect(resumeCardReading({ ...record, status: 'abandoned' }, BANK)).toBeNull()
    expect(resumeCardReading({ ...record, state: null }, BANK)).toBeNull()
    expect(resumeCardReading({ ...record, id: '' }, BANK)).toBeNull()
    expect(resumeCardReading(null, BANK)).toBeNull()

    const freeRecord = recordFromPayload(freePlayPayload(freePlay(), META))
    expect(resumeFreePlay({ ...freeRecord, status: 'abandoned' }, BANK)).toBeNull()
    expect(resumeFreePlay({ ...freeRecord, state: { v: 1, cards: [] } }, BANK)).toBeNull()
  })

  it('round-trips a finished game too (resume shows the final score)', () => {
    const finished = { ...cardReading(), status: 'finished' as const, finishedAt: '2026-12-28T16:30:00.000Z' }
    const record = recordFromPayload(cardReadingPayload(finished, META))
    const back = resumeCardReading(record, BANK)!.session
    expect(back.status).toBe('finished')
    expect(back.finishedAt).toBe('2026-12-28T16:30:00.000Z')
  })
})

/* -------------------------------------------------------------------------- */

describe('list rows — summaries for the landing page', () => {
  it('maps a game_sessions record to the CONTINUE row', () => {
    const session = goToCard(cardReading(), 2)
    const record = recordFromPayload(cardReadingPayload(session, META))
    const row = sessionSummaryFromRecord(record)

    expect(row).toEqual({
      id: 'session00000001',
      name: 'Friends Trivia 6',
      deckName: 'Friends Trivia 6',
      gameType: 'one-for-one',
      category: 'clever-decks',
      status: 'playing',
      players: ['Alice', 'Bob'],
      currentTurn: 3,
      turnsPlanned: 3,
      questionsPerCard: 3,
      startedAt: NOW.toISOString(),
      updatedAt: '2026-12-28T16:05:00.000Z'
    })
  })

  it('maps a game_results record to the GAME HISTORY row', () => {
    const record: PbGameResultRecord = {
      id: 'result000000001',
      session: 'session00000001',
      owner: 'user0000000001',
      deck: 'deck00000000001',
      deck_name: 'Friends Trivia 6',
      game_type: 'free-play',
      started_at: '2026-12-28 16:00:00.000Z',
      finished_at: '2026-12-28 16:10:00.000Z',
      duration_seconds: 600,
      turns_played: 2,
      questions_played: 5,
      correct: 3,
      wrong: 2,
      unanswered: 1,
      players: [
        { name: 'Alice', colour: '#F44336', asked: 3, correct: 2, wrong: 1 },
        { name: 'Bob', colour: '#2196F3', asked: 2, correct: 1, wrong: 1 }
      ]
    }
    const row = resultSummaryFromRecord(record)
    expect(row).toEqual({
      id: 'result000000001',
      sessionId: 'session00000001',
      name: 'Friends Trivia 6',
      deckName: 'Friends Trivia 6',
      gameType: 'free-play',
      category: 'clever-decks',
      startedAt: '2026-12-28T16:00:00.000Z',
      finishedAt: '2026-12-28T16:10:00.000Z',
      durationSeconds: 600,
      turnsPlayed: 2,
      questionsPlayed: 5,
      correct: 3,
      wrong: 2,
      unanswered: 1,
      players: [
        { name: 'Alice', colour: '#F44336', asked: 3, correct: 2, wrong: 1 },
        { name: 'Bob', colour: '#2196F3', asked: 2, correct: 1, wrong: 1 }
      ]
    })
  })

  it('skips a record with no id', () => {
    expect(sessionSummaryFromRecord({ id: '' })).toBeNull()
    expect(resultSummaryFromRecord({ id: '' })).toBeNull()
  })
})

describe('category — the landing-page shelf (clever-decks)', () => {
  it('derives clever-decks for both game types', () => {
    expect(DEFAULT_GAME_CATEGORY).toBe('clever-decks')
    expect(categoryForGameType('one-for-one')).toBe('clever-decks')
    expect(categoryForGameType('free-play')).toBe('clever-decks')
    expect(categoryForGameType('something-else')).toBe('clever-decks')
  })

  it('carries the category on the session and result payloads', () => {
    expect(cardReadingPayload(cardReading(), META).category).toBe('clever-decks')
    expect(freePlayPayload(freePlay(), { ...META, slotTags: [['friends'], [], []] }).category).toBe('clever-decks')
    expect(cardReadingResult({ ...cardReading(), status: 'finished' }, META).category).toBe('clever-decks')
    expect(freePlayResult({ ...freePlay(), status: 'finished' }, META).category).toBe('clever-decks')
  })

  it('writes the category on record fields and falls back for old clients', () => {
    const stored = sessionRecordFromBody({ started_at: '2026-12-28T16:00:00.000Z', game_type: 'free-play', category: 'clever-decks' })!
    expect(stored.category).toBe('clever-decks')
    const junk = sessionRecordFromBody({ started_at: '2026-12-28T16:00:00.000Z', game_type: 'free-play', category: 'not-a-category' })!
    expect(junk.category).toBe('clever-decks')
    const missing = sessionRecordFromBody({ started_at: '2026-12-28T16:00:00.000Z', game_type: 'free-play' })!
    expect(missing.category).toBe('clever-decks')

    const result = resultRecordFromBody({ started_at: '2026-12-28T16:00:00.000Z', finished_at: '2026-12-28T16:05:00.000Z' })!
    expect(result.category).toBe('clever-decks')
    const resultStored = resultRecordFromBody({
      started_at: '2026-12-28T16:00:00.000Z',
      finished_at: '2026-12-28T16:05:00.000Z',
      category: 'clever-decks'
    })!
    expect(resultStored.category).toBe('clever-decks')
  })

  it('reads the category off the record and derives it for rows without the column', () => {
    expect(sessionSummaryFromRecord({ id: 'session00000002', game_type: 'free-play' })!.category).toBe('clever-decks')
    expect(sessionSummaryFromRecord({ id: 'session00000003', game_type: 'one-for-one', category: 'clever-decks' })!.category).toBe('clever-decks')
    expect(resultSummaryFromRecord({ id: 'result000000002', game_type: 'one-for-one' })!.category).toBe('clever-decks')
    expect(resultSummaryFromRecord({ id: 'result000000003', game_type: 'one-for-one', category: 'clever-decks' })!.category).toBe('clever-decks')
  })
})

/* -------------------------------------------------------------------------- */

describe('server body validation', () => {
  it('clamps a session write body into the column ranges', () => {
    const fields = sessionRecordFromBody({
      game_type: 'eels',
      status: 'nope',
      questions_per_card: 999,
      turns_planned: 0,
      difficulty: 'impossible',
      reader_index: 0,
      answerer_index: 99,
      current_turn: -4,
      current_question_index: 75,
      player_order: 'zigzag',
      reader_mode: 'sideways',
      players: [{ name: '  Alice  ', colour: 'not-a-colour' }],
      started_at: '2026-12-28T16:00:00.000Z',
      finished_at: 'garbage',
      state: { v: 1, cards: [] },
      // unknown extra keys are dropped
      owner: 'attacker'
    })

    expect(fields).not.toBeNull()
    expect(fields!.game_type).toBe('one-for-one')
    expect(fields!.status).toBe('playing')
    expect(fields!.questions_per_card).toBe(50)
    expect(fields!.turns_planned).toBe(1)
    expect(fields!.difficulty).toBe('all')
    expect(fields!.reader_index).toBe(1)
    expect(fields!.answerer_index).toBe(6)
    expect(fields!.current_turn).toBe(1)
    expect(fields!.current_question_index).toBe(50)
    expect(fields!.player_order).toBe('default')
    expect(fields!.reader_mode).toBe('rotate')
    expect(fields!.players[0]).toEqual({ name: 'Alice', colour: '#F44336' })
    expect(fields!.finished_at).toBe('')
    expect(fields!.state).toEqual({ v: 1, cards: [] })
    expect('owner' in fields!).toBe(false)
  })

  it('drops an unusable snapshot instead of storing it', () => {
    const fields = sessionRecordFromBody({
      started_at: '2026-12-28T16:00:00.000Z',
      state: { v: 1, cards: 'broken' }
    })
    expect(fields!.state).toBeNull()
  })

  it('refuses a body with no usable started_at', () => {
    expect(sessionRecordFromBody({})).toBeNull()
    expect(sessionRecordFromBody({ started_at: 'yesterday-ish' })).toBeNull()
    expect(sessionRecordFromBody(null)).toBeNull()
  })

  it('accepts a real payload unchanged', () => {
    const payload = cardReadingPayload(goToCard(cardReading(), 1), META)
    const fields = sessionRecordFromBody(payload)!
    expect(fields.current_turn).toBe(2)
    expect(fields.questions_per_card).toBe(3)
    expect(fields.deck_name).toBe('Friends Trivia 6')
    expect(fields.slot_config.answersPerCard).toBe('single')
    expect(fields.state).toEqual(JSON.parse(JSON.stringify(payload.state)))
    expect(fields.started_at).toBe(NOW.toISOString())
  })

  it('keeps answersPerCard on the frozen slot strip and cleans junk to single', () => {
    const multiple = sessionRecordFromBody({
      started_at: '2026-12-28T16:00:00.000Z',
      slot_config: { colours: [], slotTitles: [], slotTags: [], answersPerCard: 'multiple' }
    })!
    expect(multiple.slot_config.answersPerCard).toBe('multiple')

    const junk = sessionRecordFromBody({
      started_at: '2026-12-28T16:00:00.000Z',
      slot_config: { answersPerCard: 'all-of-them' }
    })!
    expect(junk.slot_config.answersPerCard).toBe('single')

    const missing = sessionRecordFromBody({ started_at: '2026-12-28T16:00:00.000Z' })!
    expect(missing.slot_config.answersPerCard).toBe('single')
  })

  it('validates a result body and derives the duration when it is missing', () => {
    const fields = resultRecordFromBody({
      deck_name: 'Friends Trivia 6',
      game_type: 'free-play',
      started_at: '2026-12-28T16:00:00.000Z',
      finished_at: '2026-12-28T16:05:00.000Z',
      correct: -3,
      wrong: 2,
      players: [{ name: 'Bob', colour: '#2196F3', asked: 2, correct: 1, wrong: 1 }]
    })!
    expect(fields.duration_seconds).toBe(300)
    expect(fields.correct).toBe(0)
    expect(fields.wrong).toBe(2)
    expect(fields.unanswered).toBe(0)
    expect(fields.game_type).toBe('free-play')
    expect(fields.players).toEqual([{ name: 'Bob', colour: '#2196F3', asked: 2, correct: 1, wrong: 1 }])

    expect(resultRecordFromBody({ started_at: '2026-12-28T16:00:00.000Z' })).toBeNull()
    expect(resultRecordFromBody({ finished_at: '2026-12-28T16:05:00.000Z' })).toBeNull()
  })
})

describe('small helpers', () => {
  it('reads PocketBase date strings and ISO strings the same way', () => {
    expect(isoDate('2026-12-28 16:00:00.000Z')).toBe('2026-12-28T16:00:00.000Z')
    expect(isoDate('2026-12-28T16:00:00.000Z')).toBe('2026-12-28T16:00:00.000Z')
    expect(isoDate('')).toBe('')
    expect(isoDate('not a date')).toBe('')
  })

  it('coerces the enums to their vocabulary', () => {
    expect(normaliseDifficulty('hard')).toBe('hard')
    expect(normaliseDifficulty('extreme')).toBe('all')
    expect(sessionGameType('free-play')).toBe('free-play')
    expect(sessionGameType(undefined)).toBe('one-for-one')
  })
})
