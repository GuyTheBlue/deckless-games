// @vitest-environment nuxt
/**
 * useQuestions() wired to PocketBase: the composable loads the bank over
 * PocketBase's REST API (tags + questions, paged), maps records to Question[],
 * filters by pack / tags / difficulty / type, exposes loading + error states,
 * and degrades to the bundled JSON bank when PocketBase is unreachable.
 *
 * $fetch is mocked (mockNuxtImport) so the PocketBase path is deterministic —
 * no PocketBase instance has to be running for the suite. The bank state is
 * shared app state (`gg-question-bank`), so each test starts with reload().
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { mountSuspended, mockNuxtImport } from '@nuxt/test-utils/runtime'
import { useQuestions } from '../../app/composables/useQuestions'

const { fetchMock } = vi.hoisted(() => ({ fetchMock: vi.fn() }))
mockNuxtImport('$fetch', () => fetchMock)

const TAGS = [
  { id: 't-friends', name: 'friends', category: 'pack', label: 'Friends' },
  { id: 't-bbt', name: 'bbt', category: 'pack', label: 'The Big Bang Theory' },
  { id: 't-s1', name: 'friends-s1', category: 'season', label: 'Season 1' },
  { id: 't-easy', name: 'easy', category: 'difficulty', label: 'Easy' },
  { id: 't-hard', name: 'hard', category: 'difficulty', label: 'Hard' },
  { id: 't-open', name: 'open', category: 'format', label: 'Open' },
  { id: 't-mc', name: 'multiple-choice', category: 'format', label: 'Multiple Choice' },
  { id: 't-wed', name: 'weddings', category: 'topic', label: 'Weddings' },
  { id: 't-food', name: 'food', category: 'topic', label: 'Food' }
]

const RECORDS = [
  {
    id: 'row1',
    external_id: 'friends-001',
    question: 'Who did Monica date?',
    answer: 'Paul',
    type: 'multiple-choice',
    options: ['Richard', 'Paul', 'Steve', 'Alan'],
    pack: 'p-friends',
    tags: ['t-friends', 't-s1', 't-easy', 't-mc', 't-wed']
  },
  {
    id: 'row2',
    external_id: 'friends-002',
    question: 'What was Rachel wearing?',
    answer: 'Her wedding dress',
    type: 'open',
    options: null,
    pack: 'p-friends',
    tags: ['t-friends', 't-s1', 't-hard', 't-open', 't-food']
  },
  {
    id: 'row3',
    external_id: 'bbt-001',
    question: 'What is Sheldon\u2019s catchphrase?',
    answer: 'Bazinga',
    type: 'open',
    options: null,
    pack: 'p-bbt',
    tags: ['t-bbt', 't-easy', 't-open']
  }
]

/** PocketBase list response for one collection, honouring page/perPage. */
function pbResponse(rows: unknown[], query: Record<string, unknown> = {}) {
  const perPage = Number(query.perPage ?? 500)
  const page = Number(query.page ?? 1)
  return {
    items: rows.slice((page - 1) * perPage, page * perPage),
    page,
    perPage,
    totalItems: rows.length,
    totalPages: Math.ceil(rows.length / perPage)
  }
}

function pocketBaseFetch(path: string, options: { query?: Record<string, unknown> } = {}) {
  if (path.endsWith('/api/collections/tags/records')) return Promise.resolve(pbResponse(TAGS, options.query))
  if (path.endsWith('/api/collections/questions/records')) return Promise.resolve(pbResponse(RECORDS, options.query))
  return Promise.reject(new Error(`unexpected request ${path}`))
}

/** Mount a probe that calls useQuestions() inside a real Nuxt context. */
async function mountBank() {
  const holder: { api: ReturnType<typeof useQuestions> | null } = { api: null }
  const Probe = defineComponent({
    setup() {
      holder.api = useQuestions()
      return () => h('div', String(holder.api?.total.value ?? -1))
    }
  })
  await mountSuspended(Probe)
  if (!holder.api) throw new Error('probe never called useQuestions()')
  return holder.api
}

describe('useQuestions() — PocketBase source', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    fetchMock.mockImplementation(pocketBaseFetch)
  })

  it('loads the bank from PocketBase and exposes the loading → loaded transition', async () => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })
    fetchMock.mockImplementation(async (path: string, options: { query?: Record<string, unknown> }) => {
      await gate
      return pocketBaseFetch(path, options)
    })

    const api = await mountBank()
    const pending = api.reload()

    // In flight: loading, nothing loaded yet.
    expect(api.loading.value).toBe(true)
    expect(api.total.value).toBe(0)

    release()
    await pending

    expect(api.loading.value).toBe(false)
    expect(api.total.value).toBe(3)
    expect(api.source.value).toBe('pocketbase')
    expect(api.error.value).toBeNull()
    expect(api.warning.value).toBeNull()
    expect(api.difficulties.value).toEqual(['easy', 'medium', 'hard'])

    // Records arrive in the Question shape (options, difficulty from the tag, tag names).
    const first = api.questions.value.find(q => q.id === 'friends-001')!
    expect(first).toMatchObject({
      id: 'friends-001',
      question: 'Who did Monica date?',
      answer: 'Paul',
      difficulty: 'easy',
      type: 'multiple-choice',
      options: ['Richard', 'Paul', 'Steve', 'Alan']
    })
    expect(first.tags).toEqual(['friends', 'friends-s1', 'easy', 'multiple-choice', 'weddings'])
    expect(api.availableTags.value).toContain('friends-s1')
  }, 20000)

  it('exposes the filter tags as grouped sections — 7 axes, empty axes dropped', async () => {
    const api = await mountBank()
    await api.reload()

    // Pack → season → topic → difficulty → format: the filter-axis order, and
    // neither genre nor theme carries a tag in this bank, so they get no section.
    expect(api.availableTagGroups.value).toEqual([
      { category: 'pack', label: 'PACK', tags: ['bbt', 'friends'] },
      { category: 'season', label: 'SEASON', tags: ['friends-s1'] },
      { category: 'topic', label: 'TOPIC', tags: ['food', 'weddings'] },
      { category: 'difficulty', label: 'DIFFICULTY', tags: ['easy', 'hard'] },
      { category: 'format', label: 'FORMAT', tags: ['multiple-choice', 'open'] }
    ])
    // Every grouped tag is a filterable one — the groups are a partition of it.
    const grouped = api.availableTagGroups.value.flatMap(group => group.tags).sort()
    expect(grouped).toEqual([...api.availableTags.value].sort())
  }, 20000)

  it('filters by pack, tags (AND across categories, OR within), difficulty and type', async () => {
    const api = await mountBank()
    await api.reload()
    expect(api.total.value).toBe(3)

    // Bank order: sorted by question id (bbt-001 < friends-001 < friends-002).
    expect(api.questions.value.map(q => q.id)).toEqual(['bbt-001', 'friends-001', 'friends-002'])

    // Pack = the pack tag every question of that pack carries.
    expect(api.filterQuestions({ pack: 'friends' }).map(q => q.id)).toEqual(['friends-001', 'friends-002'])
    expect(api.filterQuestions({ pack: 'bbt' }).map(q => q.id)).toEqual(['bbt-001'])

    // Tags: AND across categories.
    expect(api.filterQuestions({ tags: ['friends', 'food'] }).map(q => q.id)).toEqual(['friends-002'])
    expect(api.filterQuestions({ tags: ['friends', 'friends-s1', 'hard'] }).map(q => q.id)).toEqual(['friends-002'])

    // Tags: OR within a category (either series).
    expect(api.filterQuestions({ tags: ['friends', 'bbt'] }).map(q => q.id))
      .toEqual(['bbt-001', 'friends-001', 'friends-002'])
    // OR within topic, AND with the pack.
    expect(api.filterQuestions({ tags: ['friends', 'weddings', 'food'] }).map(q => q.id))
      .toEqual(['friends-001', 'friends-002'])

    // Difficulty / type filters still work alongside pack.
    expect(api.filterQuestions({ difficulty: 'hard' }).map(q => q.id)).toEqual(['friends-002'])
    expect(api.filterQuestions({ type: 'multiple-choice' }).map(q => q.id)).toEqual(['friends-001'])
    expect(api.filterQuestions({ pack: 'friends', type: 'open', difficulty: 'all' }).map(q => q.id))
      .toEqual(['friends-002'])
    expect(api.filterQuestions({ pack: 'lotr' })).toEqual([])
  }, 20000)

  it('falls back to the offline JSON bank when PocketBase is unreachable, with a warning', async () => {
    fetchMock.mockImplementation(() => Promise.reject(new Error('fetch failed')))
    const api = await mountBank()
    await api.reload()

    // The bundled offline bank: 1180 Friends + 1395 Big Bang Theory questions.
    expect(api.total.value).toBe(2575)
    expect(api.source.value).toBe('fallback')
    expect(api.error.value).toBeNull()
    expect(api.warning.value).toContain('PocketBase unavailable')
    expect(api.warning.value).toContain('fetch failed')
    expect(api.filterQuestions({ pack: 'friends' })).toHaveLength(1180)
    expect(api.filterQuestions({ pack: 'bbt' })).toHaveLength(1395)
    expect(api.filterQuestions({ type: 'multiple-choice' })).toHaveLength(515)
  }, 20000)

  it('reload() retries PocketBase and replaces the fallback bank when it comes back', async () => {
    fetchMock.mockImplementation(() => Promise.reject(new Error('fetch failed')))
    const api = await mountBank()
    await api.reload()
    expect(api.source.value).toBe('fallback')

    fetchMock.mockImplementation(pocketBaseFetch)
    await api.reload()

    expect(api.source.value).toBe('pocketbase')
    expect(api.total.value).toBe(3)
    expect(api.warning.value).toBeNull()
    expect(api.error.value).toBeNull()
  }, 20000)
})
