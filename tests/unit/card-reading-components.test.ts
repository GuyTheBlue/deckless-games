// @vitest-environment nuxt
import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import CardReadingSetup from '../../app/components/card-reading/Setup.vue'
import CardReadingCard from '../../app/components/card-reading/Card.vue'
import CardReadingNavigator from '../../app/components/card-reading/Navigator.vue'
import CardReadingScoreboard from '../../app/components/card-reading/Scoreboard.vue'
import UiPixelPanel from '../../app/components/ui/PixelPanel.vue'
import { defaultCardReadingDecks, defaultCardReadingSettings } from '../../layers/trivia/app/utils/card-reading-settings'
import type { Card, CardMark, CardQuestion, Question } from '../../app/types/game'

// The settings panel itself is Nuxt UI components (auto-imported), so its suite
// runs in the Nuxt test environment: tests/unit/card-reading-settings-ui.test.ts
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

/** A card holding the given questions, with the picked question (default: none picked). */
function makeCard(
  id: string,
  questions: CardQuestion[] = [makeCardQuestion(id)],
  pickedQuestionIndex: number | null = null
): Card {
  return { id, questions, pickedQuestionIndex }
}

describe('card-reading/Setup.vue', () => {
  const counts = { all: 727, easy: 182, medium: 240, hard: 305 }

  /** Pick a template and let the page's echo land, so the deck card opens. */
  async function openTemplate(wrapper: Awaited<ReturnType<typeof mountSuspended>>, id: string, name: string) {
    await wrapper.find(`[aria-label="Open ${name}"]`).trigger('click')
    await wrapper.setProps({ activeDeckId: id })
    await nextTick()
  }

  it('opens on the template picker — the deck card comes from picking a template', async () => {
    const wrapper = await mountSuspended(CardReadingSetup, {
      props: { counts, settings: defaultCardReadingSettings(), decks: defaultCardReadingDecks() }
    })

    expect(wrapper.text()).toContain('PICK A TEMPLATE')
    expect(wrapper.findAll('[data-deck]')).toHaveLength(4)
    expect(wrapper.find('.gg-deck').exists()).toBe(false)
  })

  /** Click DEAL THE CARDS and confirm the deal dialog's CONTINUE. */
  async function dealCards(wrapper: Awaited<ReturnType<typeof mountSuspended>>) {
    await wrapper.find('[aria-label="Deal the cards"]').trigger('click')
    await nextTick()
    const all = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-deal-continue]'))
    const confirm = all.at(-1)
    if (!confirm) throw new Error('deal dialog did not open')
    confirm.click()
    await nextTick()
  }

  it('deals a picked template with a solo payload', async () => {
    const wrapper = await mountSuspended(CardReadingSetup, {
      props: { counts, settings: defaultCardReadingSettings(), decks: defaultCardReadingDecks() }
    })

    await openTemplate(wrapper, 'friends-6', 'Friends Trivia 6')
    // 6 questions per card × 6 turns = 6 cards, 36 questions, every slot Friends.
    expect(wrapper.find('[data-deck-summary]').text()).toContain('6 CARDS · 36 QUESTIONS')

    await dealCards(wrapper)

    const payload = wrapper.emitted('start')?.[0]?.[0] as Record<string, unknown>
    expect(payload).toEqual({
      players: [{ name: 'You' }],
      readerMode: 'rotate',
      difficulty: 'all',
      answersPerCard: 'single',
      questionsPerCard: 6,
      turns: 6,
      colours: defaultCardReadingSettings().colours.slice(0, 6),
      // One tag filter per question slot; every slot of this template is Friends.
      slotTags: Array.from({ length: 6 }, () => ['friends']),
      // One optional title per question slot; no title = no label.
      slotTitles: ['', '', '', '', '', '']
    })
  })

  it('deals the table\'s own seats in group mode, defaulting blank ones', async () => {
    const settings = {
      ...defaultCardReadingSettings(),
      playerMode: 'group' as const,
      playerCount: 3,
      playerNames: ['Alice', '', 'Cara', '', '', '']
    }
    const wrapper = await mountSuspended(CardReadingSetup, {
      props: { counts, settings, decks: defaultCardReadingDecks() }
    })

    await openTemplate(wrapper, 'friends-6', 'Friends Trivia 6')
    await dealCards(wrapper)

    const payload = wrapper.emitted('start')?.[0]?.[0] as Record<string, unknown>
    expect(payload.players).toEqual([{ name: 'Alice' }, { name: 'Player 2' }, { name: 'Cara' }])
  })

  it('warns on the deck card when the questions to deal are more than the matching bank', async () => {
    const wrapper = await mountSuspended(CardReadingSetup, {
      props: { counts: { all: 3, easy: 1, medium: 1, hard: 1 }, settings: defaultCardReadingSettings(), decks: defaultCardReadingDecks() }
    })

    await openTemplate(wrapper, 'friends-6', 'Friends Trivia 6')
    expect(wrapper.find('[data-deck-short]').text()).toContain('THIS DECK WILL BE SHORT')
  })
})

describe('card-reading/Card.vue', () => {
  const baseProps = {
    index: 0,
    total: 3,
    mark: null as CardMark,
    readerName: 'Alice',
    answererName: 'Bob' as string | null
  }

  it('asks the reader to pick ONE question until one is picked', async () => {
    const card = makeCard('c1', [
      makeCardQuestion('c1-q1'),
      makeCardQuestion('c1-q2'),
      makeCardQuestion('c1-q3')
    ])
    const wrapper = mount(CardReadingCard, { props: { ...baseProps, card }, global })

    const text = wrapper.text()
    expect(text).toContain('PICK ONE')
    expect(text).toContain('TURN 1 / 3')
    expect(text).toContain('3 QUESTIONS')
    expect(text).toContain('ONE QUESTION PER TURN')
    expect(text).not.toContain('What is the name of the coffee shop?')
    expect(text).not.toContain('REVEAL ANSWER')
    expect(wrapper.find('[data-mark="correct"]').exists()).toBe(false)

    const dots = wrapper.findAll('.gg-rcard__q')
    expect(dots).toHaveLength(3)
    expect(dots.every(dot => dot.attributes('aria-pressed') === 'false')).toBe(true)

    await dots[1]?.trigger('click')
    expect(wrapper.emitted('pick')).toEqual([[1]])
  })

  it('shows the picked question, its dot state and the reveal button', async () => {
    const card = makeCard('c1', [
      makeCardQuestion('c1-q1'),
      makeCardQuestion('c1-q2', { question: { ...makeCardQuestion('c1-q2').question, question: 'Who is Ross?', color: '#FF9800' } })
    ], 1)
    const wrapper = mount(CardReadingCard, { props: { ...baseProps, card }, global })

    expect(wrapper.text()).toContain('Who is Ross?')
    expect(wrapper.text()).toContain('Q2 / 2')
    expect(wrapper.text()).toContain('READER: Alice')
    expect(wrapper.text()).toContain('ANSWERING: Bob')
    expect(wrapper.text()).not.toContain('Central Perk')

    const dots = wrapper.findAll('.gg-rcard__q')
    expect(dots).toHaveLength(2)
    expect(dots[0]?.classes()).not.toContain('gg-rcard__q--picked')
    expect(dots[1]?.classes()).toContain('gg-rcard__q--picked')
    expect(dots[0]?.attributes('style')).toContain('#4CAF50')
    expect(dots[1]?.attributes('style')).toContain('#FF9800')
    expect(dots[1]?.attributes('aria-pressed')).toBe('true')

    await button(wrapper, 'REVEAL ANSWER').trigger('click')
    expect(wrapper.emitted('reveal')).toHaveLength(1)

    await dots[0]?.trigger('click')
    expect(wrapper.emitted('pick')).toEqual([[0]])
  })

  it('shows the pack badge of the picked question — a mixed deck swaps it between series', async () => {
    const friendsQ = makeCardQuestion('c1-f').question
    const bbtQ = { ...makeCardQuestion('c1-b').question, tags: ['bbt', 'season 2'] }
    const card = makeCard('c1', [
      makeCardQuestion('c1-f', { question: { ...friendsQ, tags: ['friends', 'season 1'] } }),
      makeCardQuestion('c1-b', { question: bbtQ })
    ], 0)
    const wrapper = mount(CardReadingCard, { props: { ...baseProps, card }, global })

    expect(wrapper.find('[data-pack-badge]').text()).toBe('FRIENDS')

    await wrapper.setProps({ card: makeCard('c1', card.questions, 1) })
    expect(wrapper.find('[data-pack-badge]').text()).toBe('THE BIG BANG THEORY')

    // A question with no series tag shows no pack badge at all.
    await wrapper.setProps({
      card: makeCard('c1', [makeCardQuestion('c1-x', { question: { ...friendsQ, tags: ['apartments'] } })], 0)
    })
    expect(wrapper.find('[data-pack-badge]').exists()).toBe(false)
  })

  it('shows the answer and emits a verdict once revealed', async () => {
    const wrapper = mount(CardReadingCard, {
      props: {
        ...baseProps,
        card: makeCard('c1', [makeCardQuestion('c1-q1', { revealed: true })], 0)
      },
      global
    })

    expect(wrapper.text()).toContain('Central Perk')

    await wrapper.find('[data-mark="correct"]').trigger('click')
    await wrapper.find('[data-mark="wrong"]').trigger('click')
    expect(wrapper.emitted('mark')).toEqual([['correct'], ['wrong']])
  })

  it('shows a multiple-choice question with its A) B) C) D) options and the answer as letter + text', () => {
    const mcQuestion: Question = {
      id: 'c1-mc',
      question: 'What is the name of the guy Monica dates who lies about his ex-wife?',
      answer: 'Paul',
      difficulty: 'medium',
      type: 'multiple-choice',
      options: ['Richard', 'Paul', 'Steve', 'Alan'],
      tags: ['friends'],
      color: '#4CAF50'
    }
    const hidden = mount(CardReadingCard, {
      props: {
        ...baseProps,
        card: makeCard('c1', [{ question: mcQuestion, revealed: false, answerState: 'unanswered' }], 0)
      },
      global
    })

    const options = hidden.findAll('.gg-rcard__option')
    expect(options.map(option => option.text())).toEqual(['A) Richard', 'B) Paul', 'C) Steve', 'D) Alan'])
    expect(options.map(option => option.attributes('data-option-letter'))).toEqual(['A', 'B', 'C', 'D'])
    // The right option is not given away before REVEAL ANSWER.
    expect(hidden.findAll('.gg-rcard__option--correct')).toHaveLength(0)
    expect(hidden.find('.gg-rcard__answer-text').exists()).toBe(false)

    const shown = mount(CardReadingCard, {
      props: {
        ...baseProps,
        card: makeCard('c1', [{ question: mcQuestion, revealed: true, answerState: 'unanswered' }], 0)
      },
      global
    })

    const correct = shown.findAll('.gg-rcard__option--correct')
    expect(correct).toHaveLength(1)
    expect(correct[0]?.text()).toBe('B) Paul')
    expect(shown.find('.gg-rcard__answer-text').text()).toBe('B) Paul')
  })

  it('reflects the turn mark on the card and clears it when tapped again', async () => {
    const wrapper = mount(CardReadingCard, {
      props: {
        ...baseProps,
        card: makeCard('c1', [makeCardQuestion('c1-q1', { revealed: true, answerState: 'correct' })], 0),
        mark: 'correct'
      },
      global
    })

    const correctBtn = wrapper.find('[data-mark="correct"]')
    expect(correctBtn.attributes('aria-pressed')).toBe('true')
    expect(correctBtn.classes()).toContain('gg-rcard__btn--on')
    expect(wrapper.findAll('.gg-rcard__q')[0]?.classes()).toContain('gg-rcard__q--correct')

    await correctBtn.trigger('click')
    expect(wrapper.emitted('mark')).toEqual([[null]])
  })

  it('lets the reader hide the answer again', async () => {
    const wrapper = mount(CardReadingCard, {
      props: {
        ...baseProps,
        card: makeCard('c1', [makeCardQuestion('c1-q1', { revealed: true })], 0)
      },
      global
    })

    await button(wrapper, 'HIDE ANSWER').trigger('click')
    expect(wrapper.emitted('hide')).toHaveLength(1)
  })

  it('hides the answerer line in solo mode', () => {
    const wrapper = mount(CardReadingCard, {
      props: { ...baseProps, answererName: null, card: makeCard('c1', [makeCardQuestion('c1-q1')], 0) },
      global
    })

    expect(wrapper.text()).toContain('READER: Alice')
    expect(wrapper.text()).not.toContain('ANSWERING')
  })

  it('marks only the picked dot as correct/wrong', () => {
    const card = makeCard('c1', [
      makeCardQuestion('c1-q1', { answerState: 'correct' }),
      makeCardQuestion('c1-q2', { revealed: true }),
      makeCardQuestion('c1-q3')
    ], 1)
    const wrapper = mount(CardReadingCard, { props: { ...baseProps, card }, global })

    const strip = wrapper.findAll('.gg-rcard__q')
    expect(strip).toHaveLength(3)
    expect(strip[1]?.classes()).toContain('gg-rcard__q--picked')
    expect(strip[0]?.classes()).not.toContain('gg-rcard__q--correct')
    expect(strip.every(dot => !dot.classes().includes('gg-rcard__q--wrong'))).toBe(true)
  })

  it('paints every question slot with the configured slot colour (slot 1 = red, slot 2 = blue)', () => {
    const card = makeCard('c1', [
      makeCardQuestion('c1-q1'),
      makeCardQuestion('c1-q2'),
      makeCardQuestion('c1-q3')
    ], 1)
    const wrapper = mount(CardReadingCard, {
      props: { ...baseProps, card, colours: ['#F44336', '#2196F3', '#4CAF50'] },
      global
    })

    const dots = wrapper.findAll('.gg-rcard__q')
    expect(dots[0]?.attributes('style')).toContain('#F44336')
    expect(dots[1]?.attributes('style')).toContain('#2196F3')
    expect(dots[2]?.attributes('style')).toContain('#4CAF50')
    // The dot still shows the slot number the colour maps to.
    expect(dots.map(dot => dot.text())).toEqual(['1', '2', '3'])
  })

  it('shows the picked question\'s slot title above the question, and nothing when unset', () => {
    const card = makeCard('c1', [
      makeCardQuestion('c1-q1'),
      makeCardQuestion('c1-q2')
    ], 1)

    const titled = mount(CardReadingCard, {
      props: { ...baseProps, card, titles: ['Season 1-2', 'Hard Questions'] },
      global
    })
    expect(titled.find('.gg-rcard__qtitle').text()).toBe('Hard Questions')
    // The label sits above the question text and is only the picked slot's title.
    expect(titled.text()).toContain('Hard Questions')
    expect(titled.text()).not.toContain('Season 1-2')

    // No titles passed → no label element at all.
    const untitled = mount(CardReadingCard, { props: { ...baseProps, card }, global })
    expect(untitled.find('.gg-rcard__qtitle').exists()).toBe(false)

    // Blank title → no label element either.
    const blank = mount(CardReadingCard, {
      props: { ...baseProps, card, titles: ['Season 1-2', ''] },
      global
    })
    expect(blank.find('.gg-rcard__qtitle').exists()).toBe(false)
  })

  it('shows the picked question\'s season/episode/name from the display fields', async () => {
    const baseQ = makeCardQuestion('c1-q1').question
    const card = makeCard('c1', [
      makeCardQuestion('c1-q1', {
        question: { ...baseQ, season_number: 2, episode_number: 8, episode_name: 'The One with the List' }
      })
    ], 0)
    const wrapper = mount(CardReadingCard, { props: { ...baseProps, card }, global })

    expect(wrapper.find('[data-episode-meta]').text()).toBe('S2 E8 · The One with the List')

    // No display coordinates → no episode line at all.
    const plain = mount(CardReadingCard, {
      props: { ...baseProps, card: makeCard('c2', [makeCardQuestion('c2-q1')], 0) },
      global
    })
    expect(plain.find('[data-episode-meta]').exists()).toBe(false)
  })
})

describe('card-reading/Navigator.vue', () => {
  const cards = [
    makeCard('c1', [makeCardQuestion('c1-q1', { answerState: 'correct' })], 0),
    makeCard('c2', [makeCardQuestion('c2-q1', { answerState: 'incorrect' })], 0),
    makeCard('c3'),
    makeCard('c4', [
      makeCardQuestion('c4-q1', { answerState: 'correct' }),
      makeCardQuestion('c4-q2')
    ], 0),
    makeCard('c5', [makeCardQuestion('c5-q1', { answerState: 'correct' })], null)
  ]

  it('counts turns (cards) and steps prev/next', async () => {
    const wrapper = mount(CardReadingNavigator, {
      props: { cards, currentIndex: 1 },
      global
    })

    expect(wrapper.text()).toContain('TURN 2 OF 5')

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
      props: { cards, currentIndex: 4 },
      global
    })
    expect(last.find('[aria-label="Previous turn"]').attributes('disabled')).toBeUndefined()
    expect(last.find('[aria-label="Next turn"]').attributes('disabled')).toBeDefined()
  })

  it('jumps to any turn and shows the verdict of its picked question', async () => {
    const wrapper = mount(CardReadingNavigator, {
      props: { cards, currentIndex: 0 },
      global
    })

    const jump = wrapper.findAll('.gg-qnav__dot-button')
    expect(jump).toHaveLength(5)
    expect(jump[0]?.classes()).toContain('gg-qnav__dot-button--current')
    expect(jump[0]?.classes()).toContain('gg-qnav__dot-button--correct')
    expect(jump[1]?.classes()).toContain('gg-qnav__dot-button--wrong')
    expect(jump[2]?.attributes('aria-label')).toBe('Go to turn 3')
    expect(jump[1]?.attributes('aria-label')).toBe('Go to turn 2 (wrong)')
    expect(jump[0]?.attributes('style')).toContain('#4CAF50')

    await jump[2]?.trigger('click')
    expect(wrapper.emitted('go')?.[0]).toEqual([2])
  })

  it('reads a turn verdict from its picked question only — one mark per card', () => {
    const wrapper = mount(CardReadingNavigator, {
      props: { cards, currentIndex: 0 },
      global
    })

    const jump = wrapper.findAll('.gg-qnav__dot-button')
    // Turn 4 has two questions but only its picked one counts → correct.
    expect(jump[3]?.classes()).toContain('gg-qnav__dot-button--correct')
    // Turn 5 carries a marked question but nothing was picked → no verdict.
    expect(jump[4]?.classes()).not.toContain('gg-qnav__dot-button--correct')
    expect(jump[4]?.classes()).not.toContain('gg-qnav__dot-button--wrong')
    expect(jump[4]?.attributes('aria-label')).toBe('Go to turn 5')
  })

  it('compact mode drops the jump grid and counts the cards instead', () => {
    const wrapper = mount(CardReadingNavigator, {
      props: { cards, currentIndex: 1, compact: true },
      global
    })

    // No grid of every card spread across the table.
    expect(wrapper.findAll('.gg-qnav__dot-button')).toHaveLength(0)
    expect(wrapper.find('.gg-qnav__jump').exists()).toBe(false)
    expect(wrapper.text()).toContain('CARD 2 OF 5')
    expect(wrapper.find('[data-card-count]').text()).toBe('5 CARDS IN THE DECK')
    expect(wrapper.find('[aria-label="Previous turn"]').exists()).toBe(true)
    expect(wrapper.find('[aria-label="Next turn"]').exists()).toBe(true)
  })

  it('colours a turn dot from the slot colour its picked question sits in', () => {
    const coloured = [
      // Picked slot 2 (index 1) → colours[1].
      makeCard('c1', [makeCardQuestion('c1-q1'), makeCardQuestion('c1-q2')], 1),
      // Picked slot 1 (index 0) → colours[0].
      makeCard('c2', [makeCardQuestion('c2-q1')], 0),
      // Nothing picked → falls back to the question's own colour.
      makeCard('c3', [makeCardQuestion('c3-q1')], null)
    ]
    const wrapper = mount(CardReadingNavigator, {
      props: { cards: coloured, currentIndex: 0, colours: ['#F44336', '#2196F3'] },
      global
    })

    const jump = wrapper.findAll('.gg-qnav__dot-button')
    expect(jump[0]?.attributes('style')).toContain('#2196F3')
    expect(jump[1]?.attributes('style')).toContain('#F44336')
    expect(jump[2]?.attributes('style')).toContain('#4CAF50')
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

  it('large mode adds the bigger scoring board class, default stays small', () => {
    const summary = { total: 10, correct: 5, wrong: 2, unanswered: 3 }
    const tallies = [{ playerId: 'player-1', name: 'Alice', correct: 3, wrong: 1 }]

    const large = mount(CardReadingScoreboard, { props: { summary, tallies, large: true }, global })
    expect(large.find('.gg-board').classes()).toContain('gg-board--large')

    const small = mount(CardReadingScoreboard, { props: { summary, tallies }, global })
    expect(small.find('.gg-board').classes()).not.toContain('gg-board--large')
  })
})
