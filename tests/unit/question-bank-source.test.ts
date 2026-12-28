import { describe, expect, it, vi } from 'vitest'
import {
  EMPTY_QUESTION_BANK,
  PB_PAGE_SIZE,
  fetchPocketBaseQuestions,
  loadQuestionBank,
  pbCollectionUrl
} from '../../layers/trivia/app/utils/question-bank-source'
import type { PbListFetcher, PbListResponse } from '../../layers/trivia/app/utils/question-bank-source'
import type { Question } from '../../app/types/game'

const TAGS = [
  { id: 't-friends', name: 'friends', category: 'pack', label: 'Friends' },
  { id: 't-hard', name: 'hard', category: 'difficulty', label: 'Hard' },
  { id: 't-open', name: 'open', category: 'format', label: 'Open' }
]

function pbRecord(n: number) {
  return {
    id: `row-${n}`,
    external_id: `friends-${String(n).padStart(3, '0')}`,
    question: `Question ${n}?`,
    answer: `Answer ${n}`,
    type: 'open',
    options: null,
    pack: 'p-friends',
    tags: ['t-friends', 't-hard', 't-open']
  }
}

/** A fake PocketBase list endpoint: `all` rows paged at `perPage`. */
function fakeFetcher(collections: { tags: unknown[], questions: unknown[] }) {
  const calls: { path: string, query: Record<string, string | number> }[] = []

  const fetcher = vi.fn(async (path: string, options: { query: Record<string, string | number> }): Promise<PbListResponse<unknown>> => {
    calls.push({ path, query: options.query })
    const rows = path.endsWith('/tags/records')
      ? collections.tags
      : path.endsWith('/questions/records')
        ? collections.questions
        : null
    if (!rows) throw new Error(`unexpected path ${path}`)

    const perPage = Number(options.query.perPage ?? PB_PAGE_SIZE)
    const page = Number(options.query.page ?? 1)
    return {
      items: rows.slice((page - 1) * perPage, page * perPage),
      page,
      perPage,
      totalItems: rows.length,
      totalPages: Math.ceil(rows.length / perPage)
    }
  })

  return { fetcher: fetcher as unknown as PbListFetcher, calls }
}

describe('pbCollectionUrl', () => {
  it('joins the base URL and collection path without doubling slashes', () => {
    expect(pbCollectionUrl('http://127.0.0.1:8090/', 'questions')).toBe('http://127.0.0.1:8090/api/collections/questions/records')
    expect(pbCollectionUrl('http://127.0.0.1:8090', 'tags')).toBe('http://127.0.0.1:8090/api/collections/tags/records')
  })
})

describe('fetchPocketBaseQuestions', () => {
  it('pages through questions and maps them to Question[]', async () => {
    const { fetcher, calls } = fakeFetcher({
      tags: TAGS,
      questions: Array.from({ length: PB_PAGE_SIZE + 20 }, (_, i) => pbRecord(i + 1))
    })

    const questions = await fetchPocketBaseQuestions('http://pb.test', fetcher, 5000)

    expect(questions).toHaveLength(PB_PAGE_SIZE + 20)
    expect(questions[0]).toMatchObject({
      id: 'friends-001',
      question: 'Question 1?',
      answer: 'Answer 1',
      difficulty: 'hard',
      type: 'open',
      options: null,
      tags: ['friends', 'hard', 'open']
    })
    // tags read once, questions read twice (full page + remainder page)
    expect(calls.filter(c => c.path.endsWith('/tags/records'))).toHaveLength(1)
    const questionCalls = calls.filter(c => c.path.endsWith('/questions/records'))
    expect(questionCalls.map(c => c.query.page)).toEqual([1, 2])
    expect(questionCalls.every(c => c.query.perPage === PB_PAGE_SIZE)).toBe(true)
    expect(questionCalls[0]!.query.fields).toContain('external_id')
    expect(questionCalls[0]!.query.fields).toContain('tags')
  })

  it('throws when the questions collection is empty (unusable bank → fallback)', async () => {
    const { fetcher } = fakeFetcher({ tags: TAGS, questions: [] })
    await expect(fetchPocketBaseQuestions('http://pb.test', fetcher)).rejects.toThrow(/empty/i)
  })

  it('propagates a fetch failure', async () => {
    const failing: PbListFetcher = () => Promise.reject(new Error('fetch failed'))
    await expect(fetchPocketBaseQuestions('http://pb.test', failing)).rejects.toThrow('fetch failed')
  })
})

describe('loadQuestionBank', () => {
  const pbQuestions: Question[] = [{
    id: 'friends-001', question: 'Q?', answer: 'A', difficulty: 'hard', type: 'open', options: null, tags: ['friends'], color: ''
  }]
  const fallbackQuestions: Question[] = [{
    id: 'friends-001', question: 'Q?', answer: 'A', difficulty: 'easy', type: 'open', options: null, tags: ['friends'], color: ''
  }]

  it('prefers PocketBase and reports no warning', async () => {
    const fromFallback = vi.fn(async () => fallbackQuestions)
    const result = await loadQuestionBank({ fromPocketBase: async () => pbQuestions, fromFallback })
    expect(result.source).toBe('pocketbase')
    expect(result.questions).toBe(pbQuestions)
    expect(result.warning).toBeNull()
    expect(result.error).toBeNull()
    expect(fromFallback).not.toHaveBeenCalled()
  })

  it('falls back to the offline bank when PocketBase throws, with a warning', async () => {
    const result = await loadQuestionBank({
      fromPocketBase: async () => { throw new Error('fetch failed') },
      fromFallback: async () => fallbackQuestions
    })
    expect(result.source).toBe('fallback')
    expect(result.questions).toBe(fallbackQuestions)
    expect(result.error).toBeNull()
    expect(result.warning).toContain('PocketBase unavailable')
    expect(result.warning).toContain('fetch failed')
  })

  it('reports a fatal error when both sources fail', async () => {
    const result = await loadQuestionBank({
      fromPocketBase: async () => { throw new Error('connect ECONNREFUSED') },
      fromFallback: async () => { throw new Error('offline bank is empty') }
    })
    expect(result.source).toBeNull()
    expect(result.questions).toEqual([])
    expect(result.warning).toBeNull()
    expect(result.error).toContain('Could not load the question bank')
    expect(result.error).toContain('connect ECONNREFUSED')
    expect(result.error).toContain('offline bank is empty')
  })

  it('treats an empty offline bank as a failure too', async () => {
    const result = await loadQuestionBank({
      fromPocketBase: async () => { throw new Error('down') },
      fromFallback: async () => []
    })
    expect(result.error).toContain('offline question bank is empty')
    expect(result.questions).toEqual([])
  })

  it('exposes an empty initial state', () => {
    expect(EMPTY_QUESTION_BANK).toEqual({ questions: [], source: null, warning: null, error: null })
  })
})
