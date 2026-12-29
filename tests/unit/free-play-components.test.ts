// @vitest-environment nuxt
import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import FreePlayPlayers from '../../app/components/free-play/Players.vue'
import FreePlayCard from '../../app/components/free-play/Card.vue'
import FreePlayStats from '../../app/components/free-play/Stats.vue'
import CardReadingSetup from '../../app/components/card-reading/Setup.vue'
import UiPixelPanel from '../../app/components/ui/PixelPanel.vue'
import { defaultCardReadingDecks, defaultCardReadingSettings } from '../../layers/trivia/app/utils/card-reading-settings'
import type { CardReadingDeck } from '../../layers/trivia/app/utils/card-reading-settings'
import type { FreePlayCard as FreePlayCardType, FreePlayQuestion, FreePlayPlayer } from '../../layers/trivia/app/utils/free-play'

const global = { components: { UiPixelPanel } }

const PLAYERS: FreePlayPlayer[] = [
  { id: 'player-1', name: 'Alice', colour: '#F44336' },
  { id: 'player-2', name: 'Bob', colour: '#2196F3' },
  { id: 'player-3', name: 'Cara', colour: '#4CAF50' }
]

function makeQuestion(id: string, overrides: Partial<FreePlayQuestion> = {}): FreePlayQuestion {
  return {
    question: {
      id,
      question: `Question ${id}?`,
      answer: `Answer ${id}`,
      difficulty: 'easy',
      type: 'open',
      options: null,
      tags: ['friends'],
      color: '#4CAF50'
    },
    revealed: false,
    answerState: 'unanswered',
    answeredBy: null,
    ...overrides
  }
}

function makeCard(id: string, questions: FreePlayQuestion[]): FreePlayCardType {
  return { id, questions }
}

describe('free-play/Players.vue', () => {
  it('shows a tile per player with answering / reading / next badges', () => {
    const wrapper = mount(FreePlayPlayers, {
      props: { players: PLAYERS, readerIndex: 0, answererIndex: 1, nextIndex: 2 },
      global
    })

    const tiles = wrapper.findAll('.gg-fpplayer')
    expect(tiles).toHaveLength(3)
    expect(tiles[0]?.text()).toContain('Alice')
    expect(tiles[0]?.text()).toContain('READING')
    expect(tiles[1]?.text()).toContain('ANSWERING')
    expect(tiles[2]?.text()).toContain('NEXT')
    // Each tile paints the player's own colour.
    expect(tiles[0]?.attributes('style')).toContain('#F44336')
    expect(wrapper.find('[data-player-answerer="1"]').attributes('aria-pressed')).toBe('true')
  })

  it('taps a player tile to switch the answerer and READ to hand over the card', async () => {
    const wrapper = mount(FreePlayPlayers, {
      props: { players: PLAYERS, readerIndex: 0, answererIndex: 1, nextIndex: 2 },
      global
    })

    await wrapper.find('[data-player-answerer="2"]').trigger('click')
    expect(wrapper.emitted('answerer')).toEqual([[2]])

    await wrapper.find('[data-player-reader="1"]').trigger('click')
    expect(wrapper.emitted('reader')).toEqual([[1]])
  })
})

describe('free-play/Card.vue', () => {
  const baseProps = {
    questionIndex: 1,
    cardIndex: 0,
    cardsTotal: 3,
    readerName: 'Alice',
    answererName: 'Bob'
  }

  it('shows the question counter, the card counter and the reader/answerer line', () => {
    const card = makeCard('c1', [makeQuestion('q1'), makeQuestion('q2'), makeQuestion('q3')])
    const wrapper = mount(FreePlayCard, { props: { ...baseProps, card }, global })

    const text = wrapper.text()
    expect(wrapper.find('[data-question-counter]').text()).toBe('QUESTION 2 OF 3 ON THIS CARD')
    expect(text).toContain('CARD 1 OF 3')
    expect(text).toContain('READER: Alice · ANSWERING: Bob')
    expect(text).toContain('Q2 / 3')
    expect(text).toContain('Question q2?')
  })

  it('shows the pack badge of the question in play — a mixed deck swaps it between series', async () => {
    const friendsQ = makeQuestion('q1').question
    const bbtQ = { ...makeQuestion('q2').question, tags: ['bbt', 'season 2'] }
    const card = makeCard('c1', [
      makeQuestion('q1', { question: { ...friendsQ, tags: ['friends'] } }),
      makeQuestion('q2', { question: bbtQ })
    ])
    const wrapper = mount(FreePlayCard, { props: { ...baseProps, questionIndex: 0, card }, global })

    expect(wrapper.find('[data-pack-badge]').text()).toBe('FRIENDS')

    await wrapper.setProps({ questionIndex: 1 })
    expect(wrapper.find('[data-pack-badge]').text()).toBe('THE BIG BANG THEORY')

    // A question with no series tag shows no pack badge at all.
    await wrapper.setProps({
      card: makeCard('c1', [makeQuestion('q9', { question: { ...friendsQ, tags: ['apartments'] } })])
    })
    expect(wrapper.find('[data-pack-badge]').exists()).toBe(false)
  })

  it('flags answered dots with a tick / cross badge and keeps their slot colour', () => {
    const card = makeCard('c1', [
      makeQuestion('q1', { answerState: 'correct', answeredBy: 'player-1' }),
      makeQuestion('q2', { answerState: 'incorrect', answeredBy: 'player-2', revealed: true }),
      makeQuestion('q3')
    ])
    const wrapper = mount(FreePlayCard, {
      props: { ...baseProps, card, colours: ['#F44336', '#2196F3', '#4CAF50'] },
      global
    })

    const dots = wrapper.findAll('.gg-fpcard__q')
    expect(dots).toHaveLength(3)
    // Only the current-question highlight exists — no answer-state colour class.
    expect(dots[0]?.classes()).not.toContain('gg-fpcard__q--correct')
    expect(dots[1]?.classes()).not.toContain('gg-fpcard__q--wrong')
    expect(dots[1]?.classes()).toContain('gg-fpcard__q--current')
    // Every dot still paints its own slot colour.
    expect(dots[0]?.attributes('style')).toContain('#F44336')
    expect(dots[1]?.attributes('style')).toContain('#2196F3')
    expect(dots[2]?.attributes('style')).toContain('#4CAF50')
    // The verdict is the badge: ✓ correct, ✗ wrong, nothing when unanswered.
    const marks = wrapper.findAll('.gg-fpcard__q-mark')
    expect(marks).toHaveLength(2)
    expect(marks[0]?.text()).toBe('✓')
    expect(marks[0]?.attributes('data-answer-mark')).toBe('correct')
    expect(marks[1]?.text()).toBe('✗')
    expect(marks[1]?.attributes('data-answer-mark')).toBe('wrong')
    expect(dots[2]?.find('.gg-fpcard__q-mark').exists()).toBe(false)
    expect(dots[0]?.attributes('aria-label')).toBe('Question 1 on this card — correct')
    expect(dots[1]?.attributes('aria-label')).toBe('Question 2 on this card — wrong')
    expect(dots[2]?.attributes('aria-label')).toBe('Question 3 on this card')

    expect(dots[1]?.attributes('aria-pressed')).toBe('true')

    // The active mark is pressed for the question in play (wrong).
    expect(wrapper.find('[data-mark="wrong"]').attributes('aria-pressed')).toBe('true')
    expect(wrapper.find('[data-mark="correct"]').attributes('aria-pressed')).toBe('false')
  })

  it('walks questions and cards through the pager and emits picks', async () => {
    const card = makeCard('c1', [makeQuestion('q1'), makeQuestion('q2')])
    const wrapper = mount(FreePlayCard, { props: { ...baseProps, card, questionIndex: 0 }, global })

    expect(wrapper.find('[aria-label="Previous question"]').attributes('disabled')).toBeDefined()
    await wrapper.find('[aria-label="Next question"]').trigger('click')
    expect(wrapper.emitted('next-question')).toHaveLength(1)

    await wrapper.findAll('.gg-fpcard__q')[0]?.trigger('click')
    expect(wrapper.emitted('pick-question')).toEqual([[0]])

    const last = mount(FreePlayCard, { props: { ...baseProps, card, questionIndex: 1 }, global })
    expect(last.find('[aria-label="Next question"]').attributes('disabled')).toBeDefined()
    await last.find('[aria-label="Previous question"]').trigger('click')
    expect(last.emitted('prev-question')).toHaveLength(1)
  })

  it('reveals the answer and emits the verdict for the question in play', async () => {
    const card = makeCard('c1', [makeQuestion('q1')])
    const hidden = mount(FreePlayCard, { props: { ...baseProps, card, questionIndex: 0 }, global })
    expect(hidden.text()).not.toContain('Answer q1')
    await hidden.findAll('button').find(button => button.text().includes('REVEAL ANSWER'))!.trigger('click')
    expect(hidden.emitted('reveal')).toHaveLength(1)

    const shown = mount(FreePlayCard, {
      props: { ...baseProps, card: makeCard('c1', [makeQuestion('q1', { revealed: true })]), questionIndex: 0 },
      global
    })
    expect(shown.text()).toContain('Answer q1')
    await shown.find('[data-mark="correct"]').trigger('click')
    await shown.find('[data-mark="wrong"]').trigger('click')
    expect(shown.emitted('mark')).toEqual([['correct'], ['wrong']])

    const correct = mount(FreePlayCard, {
      props: {
        ...baseProps,
        card: makeCard('c1', [makeQuestion('q1', { revealed: true, answerState: 'correct', answeredBy: 'player-1' })]),
        questionIndex: 0
      },
      global
    })
    await correct.find('[data-mark="correct"]').trigger('click')
    expect(correct.emitted('mark')).toEqual([[null]])
  })

  it('shows a multiple-choice question with its A) B) C) D) options and the answer as letter + text', () => {
    const card = makeCard('c1', [makeQuestion('q1', {
      question: {
        ...makeQuestion('q1').question,
        question: 'What is the name of the guy Monica dates who lies about his ex-wife?',
        answer: 'Paul',
        type: 'multiple-choice',
        options: ['Richard', 'Paul', 'Steve', 'Alan']
      }
    })])
    const hidden = mount(FreePlayCard, { props: { ...baseProps, card, questionIndex: 0 }, global })

    const options = hidden.findAll('.gg-fpcard__option')
    expect(options.map(option => option.text())).toEqual(['A) Richard', 'B) Paul', 'C) Steve', 'D) Alan'])
    expect(options.map(option => option.attributes('data-option-letter'))).toEqual(['A', 'B', 'C', 'D'])
    expect(hidden.findAll('.gg-fpcard__option--correct')).toHaveLength(0)
    expect(hidden.find('.gg-fpcard__answer-text').exists()).toBe(false)

    const shown = mount(FreePlayCard, {
      props: {
        ...baseProps,
        card: makeCard('c1', [makeQuestion('q1', {
          revealed: true,
          question: {
            ...makeQuestion('q1').question,
            question: 'What is the name of the guy Monica dates who lies about his ex-wife?',
            answer: 'Paul',
            type: 'multiple-choice',
            options: ['Richard', 'Paul', 'Steve', 'Alan']
          }
        })]),
        questionIndex: 0
      },
      global
    })

    const correct = shown.findAll('.gg-fpcard__option--correct')
    expect(correct).toHaveLength(1)
    expect(correct[0]?.text()).toBe('B) Paul')
    expect(shown.find('.gg-fpcard__answer-text').text()).toBe('B) Paul')
  })

  it('paints slots from the slot colours and shows the slot title above the question', () => {
    const card = makeCard('c1', [makeQuestion('q1'), makeQuestion('q2')])
    const wrapper = mount(FreePlayCard, {
      props: { ...baseProps, card, questionIndex: 1, colours: ['#F44336', '#2196F3'], titles: ['Season 1', 'Hard'] },
      global
    })

    const dots = wrapper.findAll('.gg-fpcard__q')
    expect(dots[0]?.attributes('style')).toContain('#F44336')
    expect(dots[1]?.attributes('style')).toContain('#2196F3')
    const title = wrapper.find('[data-slot-title]')
    expect(title.exists()).toBe(true)
    expect(title.text()).toBe('Hard')
    // The title chip paints the slot colour of the question in play.
    expect(wrapper.find('.gg-fpcard__qtitle-chip').exists()).toBe(true)
    expect(wrapper.text()).not.toContain('Season 1')
  })

  it('hides the title line when the slot has no title', async () => {
    const card = makeCard('c1', [makeQuestion('q1')])
    const wrapper = mount(FreePlayCard, {
      props: { ...baseProps, card, questionIndex: 0, titles: [''] },
      global
    })
    expect(wrapper.find('[data-slot-title]').exists()).toBe(false)
  })

  it('shows the question-in-play\'s season/episode/name from the display fields', async () => {
    const baseQ = makeQuestion('q2').question
    const card = makeCard('c1', [
      makeQuestion('q1'),
      makeQuestion('q2', {
        question: { ...baseQ, season_number: 4, episode_number: 12, episode_name: 'The One with the Embryos' }
      })
    ])
    const wrapper = mount(FreePlayCard, { props: { ...baseProps, card, questionIndex: 1 }, global })

    expect(wrapper.find('[data-episode-meta]').text()).toBe('S4 E12 · The One with the Embryos')

    const plain = mount(FreePlayCard, {
      props: { ...baseProps, card: makeCard('c2', [makeQuestion('q1')]), questionIndex: 0 },
      global
    })
    expect(plain.find('[data-episode-meta]').exists()).toBe(false)
  })
})

describe('free-play/Stats.vue', () => {
  it('shows deck totals plus correct / wrong / total per player', () => {
    const wrapper = mount(FreePlayStats, {
      props: {
        stats: [
          { playerId: 'player-1', name: 'Alice', colour: '#F44336', asked: 2, correct: 1, wrong: 1, total: 2 },
          { playerId: 'player-2', name: 'Bob', colour: '#2196F3', asked: 1, correct: 1, wrong: 0, total: 1 }
        ],
        summary: { questions: 8, asked: 3, correct: 2, wrong: 1, unanswered: 5 },
        readerId: 'player-1',
        answererId: 'player-2',
        heading: 'STATS SUMMARY'
      },
      global
    })

    const text = wrapper.text()
    expect(text).toContain('STATS SUMMARY')
    expect(wrapper.find('[data-total-correct]').text()).toBe('2')
    expect(wrapper.find('[data-total-wrong]').text()).toBe('1')
    expect(wrapper.find('[data-total-unanswered]').text()).toBe('5')
    expect(text).toContain('READING')
    expect(text).toContain('ANSWERING')

    const rows = wrapper.findAll('.gg-fpstats__player')
    expect(rows).toHaveLength(2)
    expect(rows[0]?.find('[data-stat-correct]').text()).toBe('1')
    expect(rows[0]?.find('[data-stat-wrong]').text()).toBe('1')
    expect(rows[0]?.find('[data-stat-total]').text()).toBe('2')
    expect(rows[1]?.find('[data-stat-total]').text()).toBe('1')
  })
})

describe('card-reading/Setup.vue — play style', () => {
  const counts = { all: 24, easy: 8, medium: 8, hard: 8 }
  /** A saved deck: a hard default's GAME STYLE row is read-only. */
  const mine: CardReadingDeck = {
    id: 'custom-mine',
    name: 'Mine',
    description: '',
    mode: 'card-reading',
    isDefault: false,
    settings: defaultCardReadingSettings(),
    createdAt: 1,
    updatedAt: 1
  }

  /** Pick the custom deck, then open the GAME STYLE overlay. */
  async function openStyle(settings = defaultCardReadingSettings()) {
    const wrapper = await mountSuspended(CardReadingSetup, {
      props: { counts, decks: [...defaultCardReadingDecks(), { ...mine, settings }] }
    })
    await wrapper.find('[aria-label="Open Mine"]').trigger('click')
    await wrapper.setProps({ activeDeckId: 'custom-mine' })
    await wrapper.find('[data-section="style"]').trigger('click')
    await nextTick()
    return wrapper
  }

  /** The newest (teleported) control in the style dialog. */
  function styleControl(selector: string): HTMLButtonElement {
    const all = Array.from(document.querySelectorAll(selector))
    const el = all[all.length - 1] as HTMLButtonElement | undefined
    if (!el) throw new Error(`no style dialog control matching "${selector}"`)
    return el
  }

  it('offers One for One and Free Play in the GAME STYLE overlay and emits the chosen type', async () => {
    const wrapper = await openStyle()

    expect(styleControl('[data-game-type="one-for-one"]').className).toContain('gg-sdlg__choice--on')
    expect(styleControl('[data-game-type="free-play"]').className).not.toContain('gg-sdlg__choice--on')

    styleControl('[data-game-type="free-play"]').click()
    await nextTick()
    expect(styleControl('[data-game-type="free-play"]').className).toContain('gg-sdlg__choice--on')

    styleControl('.gg-sdlg__save').click()
    await nextTick()

    const patch = wrapper.emitted('update:settings')?.at(-1)?.[0] as Record<string, unknown>
    expect(patch.gameType).toBe('free-play')
  })

  it('reveals the player order choices in Free Play and emits the order', async () => {
    const wrapper = await openStyle({ ...defaultCardReadingSettings(), gameType: 'free-play' })

    expect(styleControl('[data-player-order="ascending"]')).toBeTruthy()
    styleControl('[data-player-order="ascending"]').click()
    await nextTick()
    expect(styleControl('[data-player-order="ascending"]').className).toContain('gg-sdlg__choice--on')

    styleControl('.gg-sdlg__save').click()
    await nextTick()

    const patch = wrapper.emitted('update:settings')?.at(-1)?.[0] as Record<string, unknown>
    expect(patch.playerOrder).toBe('ascending')
  })
})

describe('Free Play card types', () => {
  it('deals a card whose questions carry their own verdict and answerer', () => {
    const card = makeCard('c1', [makeQuestion('q1', { answerState: 'correct', answeredBy: 'player-2' })])
    expect(card.questions[0]?.answerState).toBe('correct')
    expect(card.questions[0]?.answeredBy).toBe('player-2')
  })
})
