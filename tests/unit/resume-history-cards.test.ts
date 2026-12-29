// @vitest-environment nuxt
/**
 * Landing resume + history cards — category icon + category name, template
 * (deck) name, custom game name, player count and turn progress / score
 * (kanban:t_24394864@deckless-games).
 *
 * Heading reads: [icon] CATEGORY — TEMPLATE — CUSTOM NAME (the custom clause
 * only when the game was given a name different from its deck).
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
    players: [
      { name: 'Alice', colour: '#F44336', asked: 5, correct: 4, wrong: 1 },
      { name: 'Bob', colour: '#2196F3', asked: 4, correct: 3, wrong: 1 }
    ],
    ...patch
  }
}

describe('CONTINUE card — category, template, custom name', () => {
  it('shows the category icon and name, the deck (template) and the custom game name', async () => {
    const wrapper = await mountSuspended(LandingResumeGames, { props: { sessions: [playing()] } })

    const icon = wrapper.find('[data-resume-category-icon]')
    expect(icon.exists()).toBe(true)
    expect(icon.attributes('data-pixel-icon')).toBe('brain')
    expect(wrapper.find('[data-resume-category]').text()).toBe('CLEVER DECKS')
    expect(wrapper.find('[data-resume-deck]').text()).toBe('Friends Trivia 6')
    expect(wrapper.find('[data-resume-name]').text()).toBe('Sunday Night')

    // Heading order: category → template → custom name.
    const heading = wrapper.find('[data-resume-heading]').text()
    expect(heading.indexOf('CLEVER DECKS')).toBeLessThan(heading.indexOf('Friends Trivia 6'))
    expect(heading.indexOf('Friends Trivia 6')).toBeLessThan(heading.indexOf('Sunday Night'))
  })

  it('shows the player count and the turn progress', async () => {
    const wrapper = await mountSuspended(LandingResumeGames, { props: { sessions: [playing()] } })
    const meta = wrapper.find('.gg-resume__meta').text()

    expect(meta).toContain('● OPEN')
    expect(meta).toContain('2 PLAYERS')
    expect(meta).toContain('TURN 2 OF 6')
  })

  it('shows a single seat as 1 PLAYER', async () => {
    const wrapper = await mountSuspended(LandingResumeGames, {
      props: { sessions: [playing({ players: ['Alice'] })] }
    })
    expect(wrapper.find('.gg-resume__meta').text()).toContain('1 PLAYER')
  })

  it('drops the template clause when the game has no custom name', async () => {
    const wrapper = await mountSuspended(LandingResumeGames, {
      props: { sessions: [playing({ name: 'Friends Trivia 6' })] }
    })

    expect(wrapper.find('[data-resume-category]').text()).toBe('CLEVER DECKS')
    expect(wrapper.find('[data-resume-category-icon]').attributes('data-pixel-icon')).toBe('brain')
    expect(wrapper.find('[data-resume-deck]').exists()).toBe(false)
    expect(wrapper.find('[data-resume-name]').text()).toBe('Friends Trivia 6')
  })

  it('falls back to the Clever Decks brain when the category is missing', async () => {
    const wrapper = await mountSuspended(LandingResumeGames, {
      props: { sessions: [playing({ category: '' as SessionSummary['category'] })] }
    })

    expect(wrapper.find('[data-resume-category]').text()).toBe('CLEVER DECKS')
    expect(wrapper.find('[data-resume-category-icon]').attributes('data-pixel-icon')).toBe('brain')
  })
})

describe('GAME HISTORY card — category, template, custom name', () => {
  it('shows the category icon and name, the deck (template) and the custom game name', async () => {
    const wrapper = await mountSuspended(LandingGameHistory, { props: { results: [finished()] } })

    const icon = wrapper.find('[data-history-category-icon]')
    expect(icon.exists()).toBe(true)
    expect(icon.attributes('data-pixel-icon')).toBe('brain')
    expect(wrapper.find('[data-history-category]').text()).toBe('CLEVER DECKS')
    expect(wrapper.find('[data-history-deck]').text()).toBe('Mixed Trivia 6')
    expect(wrapper.find('[data-history-name]').text()).toBe('Final Round')

    const heading = wrapper.find('[data-history-heading]').text()
    expect(heading.indexOf('CLEVER DECKS')).toBeLessThan(heading.indexOf('Mixed Trivia 6'))
    expect(heading.indexOf('Mixed Trivia 6')).toBeLessThan(heading.indexOf('Final Round'))
  })

  it('shows the player count, the date and the score', async () => {
    const wrapper = await mountSuspended(LandingGameHistory, { props: { results: [finished()] } })
    const meta = wrapper.find('.gg-history__meta').text()

    expect(meta).toContain('■ CLOSED')
    expect(meta).toContain('2 PLAYERS')
    expect(meta).toContain('28 DEC 2026')
    expect(wrapper.find('.gg-history__score').text()).toContain('7 / 9 CORRECT')
  })

  it('shows a single seat as 1 PLAYER', async () => {
    const wrapper = await mountSuspended(LandingGameHistory, {
      props: {
        results: [finished({
          players: [{ name: 'Alice', colour: '#F44336', asked: 9, correct: 7, wrong: 2 }]
        })]
      }
    })
    expect(wrapper.find('.gg-history__meta').text()).toContain('1 PLAYER')
  })

  it('drops the template clause when the result has no custom name', async () => {
    const wrapper = await mountSuspended(LandingGameHistory, {
      props: { results: [finished({ name: 'Mixed Trivia 6' })] }
    })

    expect(wrapper.find('[data-history-category]').text()).toBe('CLEVER DECKS')
    expect(wrapper.find('[data-history-category-icon]').attributes('data-pixel-icon')).toBe('brain')
    expect(wrapper.find('[data-history-deck]').exists()).toBe(false)
    expect(wrapper.find('[data-history-name]').text()).toBe('Mixed Trivia 6')
  })

  it('falls back to the Clever Decks brain when the category is missing', async () => {
    const wrapper = await mountSuspended(LandingGameHistory, {
      props: { results: [finished({ category: '' as ResultSummary['category'] })] }
    })

    expect(wrapper.find('[data-history-category]').text()).toBe('CLEVER DECKS')
    expect(wrapper.find('[data-history-category-icon]').attributes('data-pixel-icon')).toBe('brain')
  })
})
