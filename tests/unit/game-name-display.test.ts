// @vitest-environment nuxt
/**
 * Landing lists — the game name shows on CONTINUE and GAME HISTORY, falling
 * back to the deck name when no custom name was given
 * (kanban:t_59282425@deckless-games).
 */
import { describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import LandingResumeGames from '../../app/components/landing/ResumeGames.vue'
import LandingGameHistory from '../../app/components/landing/GameHistory.vue'
import type { ResultSummary, SessionSummary } from '../../layers/trivia/app/utils/session-records'

function playing(patch: Partial<SessionSummary> = {}): SessionSummary {
  return {
    id: 'ses000000000001',
    name: 'Sunday Night',
    deckName: 'Friends Trivia 6',
    gameType: 'one-for-one',
    category: 'clever-decks',
    status: 'playing',
    players: ['Alice', 'Bob'],
    currentTurn: 2,
    turnsPlanned: 6,
    questionsPerCard: 6,
    startedAt: '2026-12-28T16:00:00.000Z',
    updatedAt: '2026-12-28T16:05:00.000Z',
    ...patch
  }
}

function finished(patch: Partial<ResultSummary> = {}): ResultSummary {
  return {
    id: 'res000000000001',
    sessionId: 'ses000000000002',
    name: 'Final Round',
    deckName: 'Mixed Trivia 6',
    gameType: 'free-play',
    category: 'clever-decks',
    startedAt: '2026-12-28T15:00:00.000Z',
    finishedAt: '2026-12-28T15:10:00.000Z',
    durationSeconds: 600,
    turnsPlayed: 3,
    questionsPlayed: 9,
    correct: 7,
    wrong: 2,
    unanswered: 0,
    players: [{ name: 'Alice', colour: '#F44336', asked: 9, correct: 7, wrong: 2 }],
    ...patch
  }
}

describe('CONTINUE list — game name', () => {
  it('shows the custom game name with the deck name beside it', async () => {
    const wrapper = await mountSuspended(LandingResumeGames, { props: { sessions: [playing()] } })

    expect(wrapper.find('[data-resume-name]').text()).toBe('Sunday Night')
    expect(wrapper.find('[data-resume-deck]').text()).toContain('Friends Trivia 6')
    expect(wrapper.text()).toContain('TURN 2 OF 6')
  })

  it('falls back to the deck name when the game has no custom name', async () => {
    const wrapper = await mountSuspended(LandingResumeGames, {
      props: { sessions: [playing({ name: 'Friends Trivia 6' })] }
    })

    expect(wrapper.find('[data-resume-name]').text()).toBe('Friends Trivia 6')
    expect(wrapper.find('[data-resume-deck]').exists()).toBe(false)
  })
})

describe('GAME HISTORY — game name', () => {
  it('shows the custom game name with the deck name beside it', async () => {
    const wrapper = await mountSuspended(LandingGameHistory, { props: { results: [finished()] } })

    expect(wrapper.find('[data-history-name]').text()).toBe('Final Round')
    expect(wrapper.find('[data-history-deck]').text()).toContain('Mixed Trivia 6')
    expect(wrapper.text()).toContain('7 / 9 CORRECT')
  })

  it('falls back to the deck name when the result has no custom name', async () => {
    const wrapper = await mountSuspended(LandingGameHistory, {
      props: { results: [finished({ name: 'Mixed Trivia 6' })] }
    })

    expect(wrapper.find('[data-history-name]').text()).toBe('Mixed Trivia 6')
    expect(wrapper.find('[data-history-deck]').exists()).toBe(false)
  })
})
