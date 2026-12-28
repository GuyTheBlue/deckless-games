/**
 * Question bank loading — PocketBase first, offline JSON fallback second.
 *
 * Pure orchestration + the PocketBase REST reads, no Vue/Nuxt so the whole
 * flow is unit tested with a fake fetcher (tests/unit/question-bank-source.test.ts).
 * `useQuestions()` passes the real `$fetch` and the lazy JSON import in.
 *
 * Why plain REST and not the `$pb` SDK: the bank must load during SSR as well
 * as in the browser, and the `$pb` plugin is client-only. Content collections
 * are public-read (`listRule: ""` on questions/tags), so an unauthenticated
 * GET works on both sides and the same code path runs everywhere.
 *
 * Reads (docs/pocketbase-schema.md §4):
 *   GET /api/collections/tags/records      id,name,category,label
 *   GET /api/collections/questions/records id,external_id,question,answer,type,options,pack,tags,season_number,episode_number,episode_name
 * both paged 500 at a time until the server says there is no next page. The
 * question rows only carry tag IDS, so the tags are fetched first and the rows
 * mapped through `questionsFromRecords` (question-records.ts).
 */
import type { Question } from '../../../../app/types/game'
import { questionsFromRecords } from './question-records'
import type { PbQuestionRecord, PbTagRecord } from './question-records'

/** PocketBase's default max page size. */
export const PB_PAGE_SIZE = 500

/** Hard stop so a broken pagination answer can never loop forever. */
export const PB_MAX_PAGES = 100

export const PB_TAG_FIELDS = 'id,name,category,label'
export const PB_QUESTION_FIELDS = 'id,external_id,question,answer,type,options,pack,tags,season_number,episode_number,episode_name'

/** Where the bank came from: PocketBase, the bundled JSON fallback, or nowhere. */
export type QuestionBankOrigin = 'pocketbase' | 'fallback' | null

export interface LoadedQuestionBank {
  questions: Question[]
  source: QuestionBankOrigin
  /** Non-fatal: PocketBase failed and the offline JSON bank took over. */
  warning: string | null
  /** Fatal: no bank could be loaded at all. */
  error: string | null
}

/** One PocketBase list response (only the fields we read). */
export interface PbListResponse<T> {
  items?: T[]
  page?: number
  perPage?: number
  totalItems?: number
  totalPages?: number
}

/** The minimal fetch shape the loader needs — `$fetch` satisfies it. */
export type PbListFetcher = <T>(path: string, options: { query: Record<string, string | number>, timeout?: number }) => Promise<PbListResponse<T>>

/** Empty initial state for the composable's shared store. */
export const EMPTY_QUESTION_BANK: LoadedQuestionBank = {
  questions: [],
  source: null,
  warning: null,
  error: null
}

/** `http://host:8090` → `http://host:8090/api/collections/<name>/records`. */
export function pbCollectionUrl(baseUrl: string, collection: string): string {
  const base = String(baseUrl ?? '').trim().replace(/\/+$/, '')
  return `${base}/api/collections/${collection}/records`
}

function messageOf(err: unknown): string {
  if (err instanceof Error && err.message) return err.message
  if (err && typeof err === 'object' && 'message' in err) {
    const message = (err as { message?: unknown }).message
    if (typeof message === 'string' && message) return message
  }
  return String(err ?? 'unknown error')
}

/** Every row of one collection: page until a short page or the last totalPages. */
async function listAllPages<T>(
  fetcher: PbListFetcher,
  path: string,
  fields: string,
  timeout?: number
): Promise<T[]> {
  const items: T[] = []

  for (let page = 1; page <= PB_MAX_PAGES; page++) {
    const options: { query: Record<string, string | number>, timeout?: number } = {
      query: { page, perPage: PB_PAGE_SIZE, fields }
    }
    if (timeout !== undefined) options.timeout = timeout

    const response = await fetcher<T>(path, options)
    const batch = Array.isArray(response?.items) ? response.items : []
    items.push(...batch)

    const totalPages = typeof response?.totalPages === 'number' ? response.totalPages : undefined
    if (batch.length < PB_PAGE_SIZE) return items
    if (totalPages !== undefined && page >= totalPages) return items
  }

  return items
}

/**
 * Read the whole bank out of PocketBase and map it to Question[].
 * Throws when PocketBase is unreachable OR holds no questions — both mean
 * "this bank is unusable", which is what the caller falls back on.
 */
export async function fetchPocketBaseQuestions(
  baseUrl: string,
  fetcher: PbListFetcher,
  timeout?: number
): Promise<Question[]> {
  const tags = await listAllPages<PbTagRecord>(fetcher, pbCollectionUrl(baseUrl, 'tags'), PB_TAG_FIELDS, timeout)
  const records = await listAllPages<PbQuestionRecord>(fetcher, pbCollectionUrl(baseUrl, 'questions'), PB_QUESTION_FIELDS, timeout)

  const questions = questionsFromRecords(records, tags)
  if (questions.length === 0) {
    throw new Error('PocketBase questions collection is empty')
  }
  return questions
}

/**
 * Load the bank: PocketBase first; when that throws, the offline JSON bank;
 * when that throws too, an empty bank with a fatal error message.
 *
 * The fallback is a degradation, not a failure: `source: 'fallback'` and a
 * `warning` say PocketBase was unreachable while the game stays playable
 * (offline PWA / dev machine without PocketBase running).
 */
export async function loadQuestionBank(sources: {
  fromPocketBase: () => Promise<Question[]>
  fromFallback: () => Promise<Question[]>
}): Promise<LoadedQuestionBank> {
  try {
    const questions = await sources.fromPocketBase()
    return { questions, source: 'pocketbase', warning: null, error: null }
  }
  catch (pbErr) {
    const pbMessage = messageOf(pbErr)

    try {
      const questions = await sources.fromFallback()
      if (questions.length === 0) throw new Error('offline question bank is empty', { cause: pbErr })
      return {
        questions,
        source: 'fallback',
        warning: `PocketBase unavailable (${pbMessage}) — playing from the offline question bank.`,
        error: null
      }
    }
    catch (fallbackErr) {
      return {
        questions: [],
        source: null,
        warning: null,
        error: `Could not load the question bank: PocketBase unavailable (${pbMessage}) and the offline bank failed (${messageOf(fallbackErr)}).`
      }
    }
  }
}
