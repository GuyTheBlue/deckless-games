import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import GameAnswerList from '../../app/components/game/AnswerList.vue'
import GameCard from '../../app/components/game/GameCard.vue'
import GameQuestionPrompt from '../../app/components/game/QuestionPrompt.vue'
import UiPixelPanel from '../../app/components/ui/PixelPanel.vue'
import type { Card, CardQuestion, Question } from '../../app/types/game'

const global = { components: { UiPixelPanel, GameQuestionPrompt, GameAnswerList } }

const OPEN_QUESTION: Question = {
  id: 'q1',
  question: 'What is the name of the coffee shop?',
  answer: 'Central Perk',
  difficulty: 'easy',
  type: 'open',
  options: null,
  tags: ['friends'],
  color: '#4CAF50'
}

const CHOICE_QUESTION: Question = {
  id: 'q2',
  question: 'Phoebe plays?',
  answer: 'Guitar',
  difficulty: 'easy',
  type: 'multiple-choice',
  options: ['Drums', 'Guitar', 'Violin', 'Piano'],
  tags: ['friends'],
  color: '#4CAF50'
}

const PAUL_QUESTION: Question = {
  id: 'q3',
  question: 'What is the name of the guy Monica dates who lies about his ex-wife?',
  answer: 'Paul',
  difficulty: 'medium',
  type: 'multiple-choice',
  options: ['Richard', 'Paul', 'Steve', 'Alan'],
  tags: ['friends'],
  color: '#4CAF50'
}

/** A one-question card (trivia mode deals one question per card). */
function makeCard(question: Question, overrides: Partial<CardQuestion> = {}): Card {
  return {
    id: question.id,
    questions: [{ question, revealed: false, answerState: 'unanswered', ...overrides }],
    pickedQuestionIndex: 0
  }
}

function markButton(wrapper: ReturnType<typeof mount>, mark: 'correct' | 'wrong') {
  const found = wrapper.find(`[data-mark="${mark}"]`)
  if (!found.exists()) throw new Error(`no ${mark} button`)
  return found
}

describe('game/QuestionPrompt.vue', () => {
  it('shows the pack badge for the question series, and nothing when there is no series tag', () => {
    const friends = mount(GameQuestionPrompt, { props: { question: OPEN_QUESTION } })
    expect(friends.find('[data-pack-badge]').text()).toBe('FRIENDS')

    const bbt = mount(GameQuestionPrompt, {
      props: { question: { ...OPEN_QUESTION, tags: ['bbt', 'season 2'] } }
    })
    expect(bbt.find('[data-pack-badge]').text()).toBe('THE BIG BANG THEORY')

    const none = mount(GameQuestionPrompt, {
      props: { question: { ...OPEN_QUESTION, tags: ['apartments'] } }
    })
    expect(none.find('[data-pack-badge]').exists()).toBe(false)
  })
})

describe('game/GameCard.vue — open questions', () => {
  it('offers REVEAL ANSWER before the card is turned over', () => {
    const wrapper = mount(GameCard, { props: { card: makeCard(OPEN_QUESTION), selected: null }, global })

    expect(wrapper.text()).toContain('REVEAL ANSWER')
    expect(wrapper.find('[data-mark="wrong"]').exists()).toBe(false)

    wrapper.find('.gg-card__btn').trigger('click')
    return expect(wrapper.emitted('reveal')).toHaveLength(1)
  })

  it('shows CORRECT and WRONG once the answer is revealed', () => {
    const wrapper = mount(GameCard, {
      props: { card: makeCard(OPEN_QUESTION, { revealed: true }), selected: null },
      global
    })

    expect(wrapper.text()).toContain('A: Central Perk')
    expect(markButton(wrapper, 'correct').text()).toBe('CORRECT')
    expect(markButton(wrapper, 'wrong').text()).toBe('WRONG')
  })

  it('reports a wrong answer as null, not as the right answer', async () => {
    const wrapper = mount(GameCard, {
      props: { card: makeCard(OPEN_QUESTION, { revealed: true }), selected: null },
      global
    })

    await markButton(wrapper, 'wrong').trigger('click')
    expect(wrapper.emitted('answer')).toEqual([[null]])

    await markButton(wrapper, 'correct').trigger('click')
    expect(wrapper.emitted('answer')).toEqual([[null], ['Central Perk']])
  })

  it('shows the WRONG verdict pressed when the card is marked incorrect', () => {
    const wrapper = mount(GameCard, {
      props: {
        card: makeCard(OPEN_QUESTION, { revealed: true, answerState: 'incorrect' }),
        selected: null
      },
      global
    })

    const wrong = markButton(wrapper, 'wrong')
    expect(wrong.attributes('aria-pressed')).toBe('true')
    expect(wrong.classes()).toContain('gg-card__btn--on')
    expect(markButton(wrapper, 'correct').attributes('aria-pressed')).toBe('false')
    expect(wrapper.find('[data-verdict]').text()).toBe('WRONG')
    expect(wrapper.find('[data-verdict]').classes()).toContain('gg-card__verdict--wrong')
  })

  it('shows the CORRECT verdict pressed when the card is marked correct', () => {
    const wrapper = mount(GameCard, {
      props: {
        card: makeCard(OPEN_QUESTION, { revealed: true, answerState: 'correct' }),
        selected: null
      },
      global
    })

    expect(markButton(wrapper, 'correct').attributes('aria-pressed')).toBe('true')
    expect(markButton(wrapper, 'wrong').attributes('aria-pressed')).toBe('false')
    expect(wrapper.find('[data-verdict]').text()).toBe('CORRECT')
    expect(wrapper.find('[data-verdict]').classes()).toContain('gg-card__verdict--correct')
  })
})

describe('game/GameCard.vue — multiple choice', () => {
  it('shows the four options as A) B) C) D) buttons and no reveal button', () => {
    const wrapper = mount(GameCard, { props: { card: makeCard(CHOICE_QUESTION), selected: null }, global })

    const buttons = wrapper.findAll('.gg-answers__btn')
    expect(buttons).toHaveLength(4)
    expect(buttons.map(b => b.text())).toEqual(['A) Drums', 'B) Guitar', 'C) Violin', 'D) Piano'])
    expect(buttons.map(b => b.attributes('data-option-letter'))).toEqual(['A', 'B', 'C', 'D'])
    expect(wrapper.text()).not.toContain('REVEAL ANSWER')
    // The answer is not given away before the card is revealed.
    expect(wrapper.find('[data-mc-answer]').exists()).toBe(false)

    wrapper.findAll('.gg-answers__btn')[1]?.trigger('click')
    return expect(wrapper.emitted('answer')).toEqual([['Guitar']])
  })

  it('displays the revealed answer as letter + text ("B) Paul"), not the bare answer', () => {
    const wrapper = mount(GameCard, {
      props: { card: makeCard(PAUL_QUESTION, { revealed: true }), selected: 'Paul' },
      global
    })

    const answer = wrapper.find('[data-mc-answer]')
    expect(answer.exists()).toBe(true)
    expect(answer.text()).toBe('B) Paul')

    // The highlighted correct button carries the same lettered label.
    const correct = wrapper.findAll('.gg-answers__btn--correct')
    expect(correct).toHaveLength(1)
    expect(correct[0]?.text()).toBe('B) Paul')
  })

  it('still prints the lettered answer after a wrong pick', () => {
    const wrapper = mount(GameCard, {
      props: { card: makeCard(PAUL_QUESTION, { revealed: true, answerState: 'incorrect' }), selected: 'Richard' },
      global
    })

    expect(wrapper.find('[data-mc-answer]').text()).toBe('B) Paul')
    expect(wrapper.findAll('.gg-answers__btn--wrong').map(b => b.text())).toEqual(['A) Richard'])
  })
})
