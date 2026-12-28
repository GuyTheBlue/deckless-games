/**
 * Integration — the question bank read from REAL PocketBase:
 * fetch (`fetchPocketBaseQuestions`) → filter → deal.
 *
 * The suite creates its own pack + tags + four questions under its
 * `TEST-QUESTIONS-` prefix, so it never depends on the imported Friends bank
 * (a fresh database with only the migrations applied still passes).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type PocketBase from 'pocketbase'
import type { RecordModel } from 'pocketbase'
import type { Question } from '../../app/types/game'
import {
  cleanTestRecordsByPrefix,
  ensurePocketBase,
  newPocketBaseClient,
  PB_URL,
  runPrefix,
  testPrefix
} from './helpers'
import {
  fetchPocketBaseQuestions,
  PB_PAGE_SIZE,
  type PbListFetcher,
  type PbListResponse
} from '../../layers/trivia/app/utils/question-bank-source'
import { filterQuestionsByTags, questionsMatchingAnySlot } from '../../layers/trivia/app/utils/question-tags'
import { filterQuestions } from '../../layers/trivia/app/utils/trivia-engine'
import { createCardReadingSession } from '../../layers/trivia/app/utils/card-reading'

const CLEANUP_PREFIX = testPrefix('QUESTIONS')
const prefix = runPrefix('QUESTIONS')
const slug = prefix.toLowerCase()

let admin: PocketBase
let packId = ''
let topicTagId = ''
let topicTagName = ''
let questionCount = 0

/** A `$fetch`-shaped fetcher over the real PocketBase REST API. */
const fetcher: PbListFetcher = async (path, options) => {
  const url = new URL(path)
  for (const [key, value] of Object.entries(options.query)) {
    url.searchParams.set(key, String(value))
  }
  const res = await fetch(url)
  if (!res.ok) throw new Error(`PocketBase ${res.status} for ${url}`)
  return await res.json() as PbListResponse<never>
}

async function findOrCreateTag(name: string, category: string): Promise<RecordModel> {
  const existing = await admin.collection('tags')
    .getFirstListItem(`name = "${name}"`, { requestKey: null })
    .catch(() => null)
  if (existing) return existing
  return admin.collection('tags').create({ name, label: name, category })
}

beforeAll(async () => {
  admin = await ensurePocketBase()
  await cleanTestRecordsByPrefix(admin, CLEANUP_PREFIX)

  // Fixture pack + tags (all under the suite prefix; the pack tag is the pack's slug).
  const pack = await admin.collection('packs').create({
    name: `${prefix} Pack`,
    slug,
    content_type: 'tv',
    description: 'integration fixture pack'
  })
  packId = pack.id

  const packTag = await admin.collection('tags').create({
    name: slug,
    label: `${prefix} Pack`,
    category: 'pack'
  })
  const topicTag = await admin.collection('tags').create({
    name: `${slug}-topic`,
    label: `${prefix} Topic`,
    category: 'topic'
  })
  topicTagId = topicTag.id
  topicTagName = `${slug}-topic`

  // Difficulty + format tags are seeded by migrations; get-or-create keeps a bare DB working.
  const hardTag = await findOrCreateTag('hard', 'difficulty')
  const easyTag = await findOrCreateTag('easy', 'difficulty')
  const openTag = await findOrCreateTag('open', 'format')
  const mcTag = await findOrCreateTag('multiple-choice', 'format')

  const baseTags = [packTag.id, topicTag.id]
  const open = (number: number, difficultyTag: string) => admin.collection('questions').create({
    external_id: `${prefix}-q${number}`,
    question: `${prefix} question ${number}?`,
    answer: `${prefix} answer ${number}`,
    type: 'open',
    options: null,
    pack: packId,
    tags: [...baseTags, difficultyTag, openTag.id]
  })

  await open(1, hardTag.id)
  await open(2, hardTag.id)
  await open(3, hardTag.id)
  await admin.collection('questions').create({
    external_id: `${prefix}-q4`,
    question: `${prefix} question 4?`,
    answer: `${prefix} answer 4`,
    type: 'multiple-choice',
    options: ['Alpha', 'Bravo', 'Charlie', 'Delta'],
    pack: packId,
    tags: [...baseTags, easyTag.id, mcTag.id]
  })
  questionCount = 4
})

afterAll(async () => {
  await cleanTestRecordsByPrefix(admin, CLEANUP_PREFIX)
})

describe('questions — fetch from real PocketBase', () => {
  it('loads the whole bank and maps the suite fixture rows', async () => {
    expect(PB_PAGE_SIZE).toBe(500)

    const bank: Question[] = await fetchPocketBaseQuestions(PB_URL, fetcher)
    const ours = bank.filter(q => q.id.startsWith(prefix))

    expect(ours).toHaveLength(questionCount)

    const q1 = ours.find(q => q.id === `${prefix}-q1`)!
    expect(q1).toMatchObject({
      question: `${prefix} question 1?`,
      answer: `${prefix} answer 1`,
      type: 'open',
      options: null,
      difficulty: 'hard'
    })
    expect(q1.tags).toContain(topicTagName)
    expect(q1.tags).toContain('hard')

    const q4 = ours.find(q => q.id === `${prefix}-q4`)!
    expect(q4.type).toBe('multiple-choice')
    expect(q4.options).toEqual(['Alpha', 'Bravo', 'Charlie', 'Delta'])
    expect(q4.difficulty).toBe('easy')
  })
})

describe('questions — filter', () => {
  let bank: Question[]

  beforeAll(async () => {
    bank = await fetchPocketBaseQuestions(PB_URL, fetcher)
  })

  it('filters by the suite topic tag (AND across tags, OR within one)', () => {
    expect(filterQuestions(bank, { tags: [topicTagName] })).toHaveLength(questionCount)
    expect(filterQuestions(bank, { tags: [topicTagName], difficulty: 'hard' })).toHaveLength(3)
    expect(filterQuestions(bank, { tags: [topicTagName], type: 'multiple-choice' })).toHaveLength(1)
    expect(filterQuestions(bank, { tags: [topicTagName, 'easy'], type: 'multiple-choice' })).toHaveLength(1)
    expect(filterQuestions(bank, { tags: [topicTagName, 'hard'] })).toHaveLength(3)
  })

  it('matches PocketBase\'s own tag-id filter (tags ~ "<id>")', async () => {
    const guest = await newPocketBaseClient()
    const list = await guest.collection('questions').getList(1, 10, {
      filter: `tags ~ "${topicTagId}"`,
      requestKey: null
    })
    expect(list.totalItems).toBe(questionCount)
  })

  it('filters by difficulty through filterQuestionsByTags', () => {
    expect(filterQuestionsByTags(bank, [topicTagName], 'all')).toHaveLength(questionCount)
    expect(filterQuestionsByTags(bank, [topicTagName], 'hard')).toHaveLength(3)
    expect(filterQuestionsByTags(bank, [topicTagName, 'easy'], 'easy')).toHaveLength(1)
  })
})

describe('questions — deal', () => {
  let bank: Question[]

  beforeAll(async () => {
    bank = await fetchPocketBaseQuestions(PB_URL, fetcher)
  })

  it('deals cards only from the slot tags and never repeats a question', () => {
    const session = createCardReadingSession(bank, {
      questionsPerCard: 2,
      turns: 2,
      slotTags: [[topicTagName], [topicTagName]],
      players: [{ name: 'Alice' }, { name: 'Bob' }],
      now: new Date('2026-12-28T16:00:00Z')
    })

    expect(session.cards).toHaveLength(2)
    const ids = session.cards.flatMap(card => card.questions.map(entry => entry.question.id))
    expect(ids).toHaveLength(4)
    expect(new Set(ids).size).toBe(4)
    for (const id of ids) {
      expect(id.startsWith(prefix)).toBe(true)
    }
    expect(session.turns).toBe(2)
    for (const card of session.cards) {
      expect(card.questions).toHaveLength(2)
      for (const entry of card.questions) {
        expect(entry.question.tags).toContain(topicTagName)
      }
    }
  })

  it('stops the deal at the filtered pool size and respects a stricter slot filter', () => {
    // Only the easy multiple-choice question matches [topic, easy].
    const session = createCardReadingSession(bank, {
      questionsPerCard: 1,
      turns: 3,
      slotTags: [[topicTagName, 'easy']],
      players: [{ name: 'Solo' }],
      now: new Date('2026-12-28T16:00:00Z')
    })

    expect(session.cards).toHaveLength(1)
    expect(session.cards[0]!.questions[0]!.question.id).toBe(`${prefix}-q4`)
  })

  it('questionsMatchingAnySlot unions the slot pools', () => {
    const pool = questionsMatchingAnySlot(bank, [[topicTagName]])
    expect(pool).toHaveLength(questionCount)
  })
})
