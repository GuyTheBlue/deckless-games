import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import CardReadingSetup from '../../app/components/card-reading/Setup.vue'
import CardReadingCard from '../../app/components/card-reading/Card.vue'
import CardReadingNavigator from '../../app/components/card-reading/Navigator.vue'
import CardReadingScoreboard from '../../app/components/card-reading/Scoreboard.vue'
import UiPixelPanel from '../../app/components/ui/PixelPanel.vue'
import type { Card, CardMark, CardQuestion } from '../../app/types/game'

const global = { components: { UiPixelPanel } }

function button(wrapper: ReturnType<typeof mount>, text: string) {
  const found = wrapper.findAll('button').find(b => b.text().includes(text))
  if (!found) throw new Error(`no button matching "${text}"`)
  return found
}

function makeCardQuestion(
  id: string,
  overrides: Partial<CardQuestion> = {}
): CardQuestion {
  return {
    question: {
      id,
      question: 'What is the name of the coffee shop?',
      answer: 'Central Perk',
      difficulty: 'easy',
      type: 'open',
      options: null,
      tags: ['friends'],
      color: '#4CAF50'
    },
    revealed: false,
    answerState: 'unanswered',
    ...overrides
  }
}

/** A card holding the given questions (default: one question). */
function makeCard(id: string, questions: CardQuestion[] = [makeCardQuestion(id)]): Card {
  return { id, questions }
}

describe('card-reading/Setup.vue', () => {
  const counts = { all: 727, easy: 182, medium: 240, hard: 305 }

  it('starts in solo mode and emits a solo payload', async () => {
    const wrapper = mount(CardReadingSetup, { props: { counts }, global })

    expect(wrapper.text()).toContain('1 PLAYER')
    expect(wrapper.text()).toContain('727 QUESTION')
    expect(wrapper.text()).toContain('QUESTIONS PER CARD')
    expect(wrapper.text()).toContain('TURNS')
    expect(wrapper.text()).toContain('ONE TURN = ONE CARD')
    expect(wrapper.find('input').exists()).toBe(false)

    await wrapper.find('form').trigger('submit')

    const payload = wrapper.emitted('start')?.[0]?.[0] as Record<string, unknown>
    expect(payload).toEqual({
      players: [{ name: 'You' }],
      readerMode: 'rotate',
      difficulty: 'all',
      questionsPerCard: 10,
      turns: 1
    })
  })

  it('collects names in group mode and defaults blank ones', async () => {
    const wrapper = mount(CardReadingSetup, { props: { counts }, global })

    await button(wrapper, '2+ PLAYERS').trigger('click')
    let inputs = wrapper.findAll('input')
    expect(inputs).toHaveLength(2)

    await inputs[0]?.setValue('  Alice ')
    await button(wrapper, 'ADD PLAYER').trigger('click')
    inputs = wrapper.findAll('input')
    expect(inputs).toHaveLength(3)

    await inputs[2]?.setValue('Cara')
    await button(wrapper, 'STAYS').trigger('click')
    await button(wrapper, 'HARD').trigger('click')
    await wrapper.find('form').trigger('submit')

    const payload = wrapper.emitted('start')?.[0]?.[0] as Record<string, unknown>
    expect(payload.players).toEqual([{ name: 'Alice' }, { name: 'Player 2' }, { name: 'Cara' }])
    expect(payload.readerMode).toBe('stay')
    expect(payload.difficulty).toBe('hard')
  })

  it('steps questions per card and turns, and removes seats', async () => {
    const wrapper = mount(CardReadingSetup, { props: { counts }, global })

    await wrapper.find('[aria-label="More questions per card"]').trigger('click')
    await wrapper.find('[aria-label="More turns"]').trigger('click')
    // 2 turns = 2 cards; 11 questions per card = 22 questions on the table.
    expect(wrapper.text()).toContain('2 CARDS · 22 QUESTIONS')

    await button(wrapper, '2+ PLAYERS').trigger('click')
    expect(wrapper.findAll('input')).toHaveLength(2)
    // Two seats is the floor — no remove button until a third player is added.
    expect(wrapper.find('[aria-label="Remove player 2"]').exists()).toBe(false)

    await button(wrapper, 'ADD PLAYER').trigger('click')
    expect(wrapper.findAll('input')).toHaveLength(3)
    await wrapper.find('[aria-label="Remove player 2"]').trigger('click')
    expect(wrapper.findAll('input')).toHaveLength(2)

    await wrapper.find('form').trigger('submit')
    const payload = wrapper.emitted('start')?.[0]?.[0] as { questionsPerCard: number, turns: number }
    expect(payload.questionsPerCard).toBe(11)
    expect(payload.turns).toBe(2)
  })

  it('warns when the questions to deal are more than the matching bank', () => {
    const wrapper = mount(CardReadingSetup, { props: { counts: { all: 3, easy: 1, medium: 1, hard: 1 } }, global })
    expect(wrapper.text()).toContain('DECK WILL BE SHORT')
  })
})

describe('card-reading/Card.vue', () => {
  const baseProps = {
    index: 0,
    total: 3,
    questionIndex: 0,
    mark: null as CardMark,
    readerName: 'Alice',
    answererName: 'Bob' as string | null
  }

  it('hides the answer until the reader reveals it', async () => {
    const wrapper = mount(CardReadingCard, { props: { ...baseProps, card: makeCard('c1') }, global })

    expect(wrapper.text()).toContain('What is the name of the coffee shop?')
    expect(wrapper.text()).toContain('easy')
    expect(wrapper.text()).toContain('READER: Alice')
    expect(wrapper.text()).toContain('ANSWERING: Bob')
    expect(wrapper.text()).toContain('TURN 1 / 3')
    expect(wrapper.text()).toContain('Q1 / 1')
    expect(wrapper.text()).not.toContain('Central Perk')
    expect(wrapper.find('[data-mark="correct"]').exists()).toBe(false)

    await button(wrapper, 'REVEAL ANSWER').trigger('click')
    expect(wrapper.emitted('reveal')).toHaveLength(1)
  })

  it('shows the answer and emits a verdict once revealed', async () => {
    const wrapper = mount(CardReadingCard, {
      props: {
        ...baseProps,
        card: makeCard('c1', [makeCardQuestion('c1-q1', { revealed: true })])
      },
      global
    })

    expect(wrapper.text()).toContain('Central Perk')

    await wrapper.find('[data-mark="correct"]').trigger('click')
    await wrapper.find('[data-mark="wrong"]').trigger('click')
    expect(wrapper.emitted('mark')).toEqual([['correct'], ['wrong']])
  })

  it('reflects an existing mark and clears it when tapped again', async () => {
    const wrapper = mount(CardReadingCard, {
      props: {
        ...baseProps,
        card: makeCard('c1', [makeCardQuestion('c1-q1', { revealed: true, answerState: 'correct' })]),
        mark: 'correct'
      },
      global
    })

    const correctBtn = wrapper.find('[data-mark="correct"]')
    expect(correctBtn.attributes('aria-pressed')).toBe('true')
    expect(correctBtn.classes()).toContain('gg-rcard__btn--on')

    await correctBtn.trigger('click')
    expect(wrapper.emitted('mark')).toEqual([[null]])
  })

  it('lets the reader hide the answer again', async () => {
    const wrapper = mount(CardReadingCard, {
      props: {
        ...baseProps,
        card: makeCard('c1', [makeCardQuestion('c1-q1', { revealed: true })])
      },
      global
    })

    await button(wrapper, 'HIDE ANSWER').trigger('click')
    expect(wrapper.emitted('hide')).toHaveLength(1)
  })

  it('hides the answerer line in solo mode', () => {
    const wrapper = mount(CardReadingCard, {
      props: { ...baseProps, answererName: null, card: makeCard('c1') },
      global
    })

    expect(wrapper.text()).toContain('READER: Alice')
    expect(wrapper.text()).not.toContain('ANSWERING')
  })

  it('holds several questions: steps through them and shows each one\'s verdict', async () => {
    const card = makeCard('c1', [
      makeCardQuestion('c1-q1', { answerState: 'correct' }),
      makeCardQuestion('c1-q2', { revealed: true }),
      makeCardQuestion('c1-q3', { answerState: 'incorrect' })
    ])

    const wrapper = mount(CardReadingCard, {
      props: { ...baseProps, card, questionIndex: 1 },
      global
    })

    expect(wrapper.text()).toContain('Q2 / 3')
    expect(wrapper.text()).toContain('Central Perk')

    const strip = wrapper.findAll('.gg-rcard__q')
    expect(strip).toHaveLength(3)
    expect(strip[1]?.classes()).toContain('gg-rcard__q--current')
    expect(strip[0]?.classes()).toContain('gg-rcard__q--correct')
    expect(strip[2]?.classes()).toContain('gg-rcard__q--wrong')

    await strip[0]?.trigger('click')
    expect(wrapper.emitted('question')).toEqual([[0]])
  })
})

describe('card-reading/Navigator.vue', () => {
  const cards = [
    makeCard('c1', [makeCardQuestion('c1-q1', { answerState: 'correct' })]),
    makeCard('c2', [makeCardQuestion('c2-q1', { answerState: 'incorrect' })]),
    makeCard('c3'),
    makeCard('c4', [
      makeCardQuestion('c4-q1', { answerState: 'correct' }),
      makeCardQuestion('c4-q2')
    ])
  ]

  it('counts turns (cards) and steps prev/next', async () => {
    const wrapper = mount(CardReadingNavigator, {
      props: { cards, currentIndex: 1 },
      global
    })

    expect(wrapper.text()).toContain('TURN 2 OF 4')

    const prev = wrapper.find('[aria-label="Previous turn"]')
    const next = wrapper.find('[aria-label="Next turn"]')
    expect(prev.attributes('disabled')).toBeUndefined()
    expect(next.attributes('disabled')).toBeUndefined()

    await prev.trigger('click')
    await next.trigger('click')
    expect(wrapper.emitted('prev')).toHaveLength(1)
    expect(wrapper.emitted('next')).toHaveLength(1)
  })

  it('disables prev on the first turn and next on the last', () => {
    const first = mount(CardReadingNavigator, {
      props: { cards, currentIndex: 0 },
      global
    })
    expect(first.find('[aria-label="Previous turn"]').attributes('disabled')).toBeDefined()
    expect(first.find('[aria-label="Next turn"]').attributes('disabled')).toBeUndefined()

    const last = mount(CardReadingNavigator, {
      props: { cards, currentIndex: 3 },
      global
    })
    expect(last.find('[aria-label="Previous turn"]').attributes('disabled')).toBeUndefined()
    expect(last.find('[aria-label="Next turn"]').attributes('disabled')).toBeDefined()
  })

  it('jumps to any turn and shows its verdict and colour', async () => {
    const wrapper = mount(CardReadingNavigator, {
      props: { cards, currentIndex: 0 },
      global
    })

    const jump = wrapper.findAll('.gg-qnav__dot-button')
    expect(jump).toHaveLength(4)
    expect(jump[0]?.classes()).toContain('gg-qnav__dot-button--current')
    expect(jump[0]?.classes()).toContain('gg-qnav__dot-button--correct')
    expect(jump[1]?.classes()).toContain('gg-qnav__dot-button--wrong')
    expect(jump[2]?.attributes('aria-label')).toBe('Go to turn 3')
    expect(jump[1]?.attributes('aria-label')).toBe('Go to turn 2 (wrong)')
    expect(jump[0]?.attributes('style')).toContain('#4CAF50')

    await jump[2]?.trigger('click')
    expect(wrapper.emitted('go')?.[0]).toEqual([2])
  })

  it('only marks a card correct/wrong once every question on it is answered', () => {
    const wrapper = mount(CardReadingNavigator, {
      props: { cards, currentIndex: 0 },
      global
    })

    // Turn 4 holds two questions and one is still unanswered.
    const fourth = wrapper.findAll('.gg-qnav__dot-button')[3]
    expect(fourth?.classes()).not.toContain('gg-qnav__dot-button--correct')
    expect(fourth?.classes()).not.toContain('gg-qnav__dot-button--wrong')
  })
})

describe('card-reading/Scoreboard.vue', () => {
  it('shows totals, per-player lines and the reader tag', () => {
    const wrapper = mount(CardReadingScoreboard, {
      props: {
        summary: { total: 10, correct: 5, wrong: 2, unanswered: 3 },
        tallies: [
          { playerId: 'player-1', name: 'Alice', correct: 3, wrong: 1 },
          { playerId: 'player-2', name: 'Bob', correct: 2, wrong: 1 }
        ],
        readerId: 'player-2'
      },
      global
    })

    const text = wrapper.text()
    expect(text).toContain('SCOREBOARD')
    expect(text).toContain('Alice')
    expect(text).toContain('Bob')
    expect(text).toContain('READER')
    expect(wrapper.findAll('.gg-board__player')).toHaveLength(2)
    expect(wrapper.findAll('.gg-board__value').map(v => v.text())).toEqual(['5', '2', '3'])
    expect(wrapper.findAll('.gg-board__player-score').map(v => v.text().replace(/\s+/g, ''))).toEqual(['3/1', '2/1'])
  })
})
