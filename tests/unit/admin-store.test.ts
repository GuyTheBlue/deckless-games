/**
 * Admin data-layer unit tests — the pure validation/mapping helpers behind
 * server/utils/admin-store.ts (kanban:t_06b92687@deckless-games):
 *   adminUserFromRecord         users row → AdminUser
 *   normaliseAdminRole          role input guard
 *   adminQuestionInputFromBody  question write validation (open + MC)
 *   adminQuestionFromRecord     question row → AdminQuestion (options, tags)
 */
import { beforeAll, describe, expect, it } from 'vitest'

// The admin store leans on Nitro's auto-imported `createError` (a plain h3
// error factory). Give it the same shape so the validation helpers throw
// status-carrying errors the way they do inside Nitro.
beforeAll(() => {
  const scope = globalThis as unknown as Record<string, unknown>
  scope.createError = (input: { statusCode?: number, statusMessage?: string, message?: string }) => {
    const error = new Error(input.message || input.statusMessage || 'Error') as Error & { statusCode?: number, statusMessage?: string }
    error.statusCode = input.statusCode ?? 500
    if (input.statusMessage) error.statusMessage = input.statusMessage
    return error
  }
})

type AdminStore = typeof import('../../server/utils/admin-store')

let store: AdminStore

beforeAll(async () => {
  store = await import('../../server/utils/admin-store')
})

function thrownStatus(fn: () => unknown): number | undefined {
  try {
    fn()
  }
  catch (err) {
    return (err as { statusCode?: number }).statusCode
  }
  return undefined
}

describe('adminUserFromRecord', () => {
  it('maps a users row and defaults missing/unknown roles to player', () => {
    const user = store.adminUserFromRecord({
      id: 'u1',
      email: 'player@example.com',
      name: 'Test Player',
      role: 'admin',
      verified: true,
      created: '2026-12-28 10:00:00.000Z',
      updated: '2026-12-28 11:00:00.000Z'
    })
    expect(user).toEqual({
      id: 'u1',
      email: 'player@example.com',
      name: 'Test Player',
      role: 'admin',
      verified: true,
      created: '2026-12-28 10:00:00.000Z',
      updated: '2026-12-28 11:00:00.000Z'
    })

    expect(store.adminUserFromRecord({ id: 'u2' })?.role).toBe('player')
    expect(store.adminUserFromRecord({ id: 'u3', role: 'weird' })?.role).toBe('player')
    expect(store.adminUserFromRecord(null)).toBeNull()
    expect(store.adminUserFromRecord({ email: 'no-id@example.com' } as never)).toBeNull()
  })
})

describe('normaliseAdminRole', () => {
  it('accepts player/admin (case-insensitive, trimmed) and rejects anything else', () => {
    expect(store.normaliseAdminRole('admin')).toBe('admin')
    expect(store.normaliseAdminRole(' ADMIN ')).toBe('admin')
    expect(store.normaliseAdminRole('player')).toBe('player')
    expect(thrownStatus(() => store.normaliseAdminRole('superuser'))).toBe(400)
    expect(thrownStatus(() => store.normaliseAdminRole(''))).toBe(400)
    expect(thrownStatus(() => store.normaliseAdminRole(undefined))).toBe(400)
  })
})

describe('adminQuestionInputFromBody', () => {
  const validOpen = {
    question: 'Who was Ross\'s first wife?',
    answer: 'Carol',
    type: 'open',
    pack: 'pack1',
    tags: ['tag1']
  }

  it('cleans a valid open question', () => {
    const input = store.adminQuestionInputFromBody({
      ...validOpen,
      question: '  Who was Ross\'s first wife?  ',
      externalId: '  ext-1 '
    })
    expect(input).toEqual({
      externalId: 'ext-1',
      question: 'Who was Ross\'s first wife?',
      answer: 'Carol',
      type: 'open',
      options: [],
      pack: 'pack1',
      tags: ['tag1']
    })
  })

  it('accepts a multiple-choice question with 4+ options', () => {
    const input = store.adminQuestionInputFromBody({
      ...validOpen,
      type: 'multiple-choice',
      options: ['A', 'B', 'C', 'D', ' ']
    })
    expect(input.type).toBe('multiple-choice')
    expect(input.options).toEqual(['A', 'B', 'C', 'D'])
  })

  it('rejects a multiple-choice question with fewer than 4 options', () => {
    expect(thrownStatus(() => store.adminQuestionInputFromBody({
      ...validOpen,
      type: 'multiple-choice',
      options: ['A', 'B', 'C']
    }))).toBe(400)
    expect(thrownStatus(() => store.adminQuestionInputFromBody({
      ...validOpen,
      type: 'multiple-choice'
    }))).toBe(400)
  })

  it('rejects empty text, unknown types, missing pack/tags and dedupes tags', () => {
    expect(thrownStatus(() => store.adminQuestionInputFromBody({ ...validOpen, question: '   ' }))).toBe(400)
    expect(thrownStatus(() => store.adminQuestionInputFromBody({ ...validOpen, answer: '' }))).toBe(400)
    expect(thrownStatus(() => store.adminQuestionInputFromBody({ ...validOpen, type: 'essay' }))).toBe(400)
    expect(thrownStatus(() => store.adminQuestionInputFromBody({ ...validOpen, pack: '' }))).toBe(400)
    expect(thrownStatus(() => store.adminQuestionInputFromBody({ ...validOpen, tags: [] }))).toBe(400)
    expect(thrownStatus(() => store.adminQuestionInputFromBody({ ...validOpen, tags: ['', '  '] }))).toBe(400)
    expect(thrownStatus(() => store.adminQuestionInputFromBody({ ...validOpen, externalId: 'x'.repeat(65) }))).toBe(400)
    expect(thrownStatus(() => store.adminQuestionInputFromBody(null))).toBe(400)

    const deduped = store.adminQuestionInputFromBody({ ...validOpen, tags: ['tag1', 'tag1', 'tag2'] })
    expect(deduped.tags).toEqual(['tag1', 'tag2'])
  })
})

describe('adminQuestionFromRecord', () => {
  const packs = new Map([['p1', 'Friends']])
  const tags = new Map([['t1', 'friends'], ['t2', 'hard']])

  it('maps an MC row with options, pack name and tag names', () => {
    const question = store.adminQuestionFromRecord({
      id: 'q1',
      external_id: 'friends-001',
      question: 'Prompt',
      answer: 'Answer',
      type: 'multiple-choice',
      options: ['One', 'Two', 'Three', 'Four'],
      pack: 'p1',
      tags: ['t1', 't2', 'missing'],
      created: '2026-12-28 10:00:00.000Z',
      updated: '2026-12-28 10:00:00.000Z'
    }, packs, tags)
    expect(question).toMatchObject({
      id: 'q1',
      externalId: 'friends-001',
      question: 'Prompt',
      answer: 'Answer',
      type: 'multiple-choice',
      options: ['One', 'Two', 'Three', 'Four'],
      pack: 'p1',
      packName: 'Friends',
      tags: ['t1', 't2', 'missing'],
      tagNames: ['friends', 'hard']
    })
  })

  it('drops options on an open question and parses JSON-text options', () => {
    const open = store.adminQuestionFromRecord({
      id: 'q2', question: 'Q', answer: 'A', type: 'open', options: ['ignored'], pack: 'p1', tags: ['t1']
    }, packs, tags)
    expect(open?.options).toEqual([])

    const fromText = store.adminQuestionFromRecord({
      id: 'q3', question: 'Q', answer: 'A', type: 'multiple-choice',
      options: '["A","B","C","D"]', pack: 'p1', tags: []
    }, packs, tags)
    expect(fromText?.options).toEqual(['A', 'B', 'C', 'D'])
    expect(store.adminQuestionFromRecord(null, packs, tags)).toBeNull()
  })
})
