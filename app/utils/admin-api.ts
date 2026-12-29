/**
 * Client for the /api/admin/* routes (kanban:t_06b92687@deckless-games).
 *
 * Thin wrappers over $fetch so the admin page components stay presentational:
 * every call goes through the session cookie, and the server's requireAdmin
 * gate is the real authority (401 signed out, 403 non-admin).
 *
 * The function names carry an `api` prefix on purpose: Nuxt auto-imports
 * app/utils into server routes too, and a client helper named like the server
 * store function (deleteAdminDeck, updateAdminQuestion, …) would shadow it
 * inside server/api/admin/*. Distinct names keep both namespaces intact.
 */
import type {
  AdminDeck,
  AdminQuestion,
  AdminQuestionInput,
  AdminQuestionPage,
  AdminResultSummary,
  AdminSessionSummary,
  AdminUser
} from '~~/server/utils/admin-store'
import type { DeckWriteDraft } from '~~/layers/trivia/app/utils/deck-records'
import type { UserRole } from '~/utils/pb-auth'

export type {
  AdminDeck,
  AdminQuestion,
  AdminQuestionInput,
  AdminQuestionPage,
  AdminResultSummary,
  AdminSessionSummary,
  AdminUser,
  DeckWriteDraft
}

export async function apiAdminUsers(): Promise<AdminUser[]> {
  const res = await $fetch<{ users?: AdminUser[] }>('/api/admin/users')
  return res?.users ?? []
}

export async function apiSetUserRole(id: string, role: UserRole): Promise<AdminUser> {
  const res = await $fetch<{ user: AdminUser }>(`/api/admin/users/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: { role }
  })
  return res.user
}

export async function apiDeleteUser(id: string): Promise<void> {
  await $fetch(`/api/admin/users/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export async function apiAdminDecks(): Promise<AdminDeck[]> {
  const res = await $fetch<{ decks?: AdminDeck[] }>('/api/admin/decks')
  return res?.decks ?? []
}

/** Save a deck edit — the draft shape POST/PUT /api/decks also take. */
export async function apiSaveDeck(id: string, draft: DeckWriteDraft): Promise<AdminDeck> {
  const res = await $fetch<{ deck: AdminDeck }>(`/api/admin/decks/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: draft
  })
  return res.deck
}

export async function apiDeleteDeck(id: string): Promise<void> {
  await $fetch(`/api/admin/decks/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export async function apiAdminQuestions(query: {
  search?: string
  pack?: string
  page?: number
  perPage?: number
} = {}): Promise<AdminQuestionPage> {
  return await $fetch<AdminQuestionPage>('/api/admin/questions', {
    query: {
      q: query.search || undefined,
      pack: query.pack || undefined,
      page: query.page || 1,
      perPage: query.perPage || 25
    }
  })
}

export async function apiCreateQuestion(input: AdminQuestionInput): Promise<AdminQuestion> {
  const res = await $fetch<{ question: AdminQuestion }>('/api/admin/questions', {
    method: 'POST',
    body: input
  })
  return res.question
}

export async function apiUpdateQuestion(id: string, input: AdminQuestionInput): Promise<AdminQuestion> {
  const res = await $fetch<{ question: AdminQuestion }>(`/api/admin/questions/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: input
  })
  return res.question
}

export async function apiDeleteQuestion(id: string): Promise<void> {
  await $fetch(`/api/admin/questions/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export async function apiAdminSessions(): Promise<AdminSessionSummary[]> {
  const res = await $fetch<{ sessions?: AdminSessionSummary[] }>('/api/admin/sessions')
  return res?.sessions ?? []
}

export async function apiAdminResults(): Promise<AdminResultSummary[]> {
  const res = await $fetch<{ results?: AdminResultSummary[] }>('/api/admin/results')
  return res?.results ?? []
}
