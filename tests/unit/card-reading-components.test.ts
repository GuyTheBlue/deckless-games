import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import CardReadingSetup from '../../app/components/card-reading/Setup.vue'
import CardReadingCard from '../../app/components/card-reading/Card.vue'
import CardReadingNavigator from '../../app/components/card-reading/Navigator.vue'
import CardReadingScoreboard from '../../app/components/card-reading/Scoreboard.vue'
import CardReadingSettingsPanel from '../../app/components/card-reading/SettingsPanel.vue'
import UiPixelPanel from '../../app/components/ui/PixelPanel.vue'
import { SLOT_PALETTE } from '../../layers/trivia/app/utils/card-reading'
import {
  defaultCardReadingSettings,
  normaliseCardReadingSettings
} from '../../layers/trivia/app/utils/card-reading-settings'
import type { Card, CardMark, CardQuestion } from '../../app/types/game'

const global = { components: { UiPixelPanel, CardReadingSettingsPanel } }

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

  it('starts in solo mode and emits a solo payload', async () => {
    const wrapper = mount(CardReadingSetup, { props: { counts }, global })

    expect(wrapper.text()).toContain('1 PLAYER')
    expect(wrapper.text()).toContain('727 QUESTION')
    expect(wrapper.text()).toContain('QUESTIONS PER CARD')
    expect(wrapper.text()).toContain('THE READER PICKS ONE OF THEM PER TURN')
    expect(wrapper.text()).toContain('TURNS')
    expect(wrapper.text()).toContain('ONE TURN = ONE CARD')
    expect(wrapper.find('input').exists()).toBe(false)
    // Defaults: 6 questions per card × 6 turns = 6 cards, 36 questions.
    expect(wrapper.text()).toContain('6 CARDS · 36 QUESTIONS')

    await wrapper.find('form').trigger('submit')

    const payload = wrapper.emitted('start')?.[0]?.[0] as Record<string, unknown>
    expect(payload).toEqual({
      players: [{ name: 'You' }],
      readerMode: 'rotate',
      difficulty: 'all',
      questionsPerCard: 6,
      turns: 6,
      colours: defaultCardReadingSettings().colours.slice(0, 6)
    })
  })

  it('opens the settings panel from the setup screen and shows the pack forecast', async () => {
    const wrapper = mount(CardReadingSetup, { props: { counts }, global })

    expect(wrapper.find('.gg-cset').exists()).toBe(false)

    await wrapper.find('.gg-setup__settings-toggle').trigger('click')

    expect(wrapper.find('.gg-setup__settings-toggle').attributes('aria-expanded')).toBe('true')
    expect(wrapper.find('.gg-cset').exists()).toBe(true)
    expect(wrapper.text()).toContain('QUESTIONS PER CARD')
    expect(wrapper.text()).toContain('COLOUR PER QUESTION SLOT')
    // 727 available ÷ 6 per card = 121 potential cards — the whole pack, no 10 cap.
    expect(wrapper.find('[data-forecast="usage"]').text()).toBe('USING 6 × 6 = 36 QUESTIONS OUT OF 727 AVAILABLE')
    expect(wrapper.find('[data-forecast="pack"]').text()).toBe('727 ÷ 6 = 121 POTENTIAL CARDS IN THIS PACK')
    expect(button(wrapper, 'RESET TO DEFAULTS').exists()).toBe(true)
  })

  it('emits update:settings when a question slot is repainted', async () => {
    const wrapper = mount(CardReadingSetup, { props: { counts }, global })
    await wrapper.find('.gg-setup__settings-toggle').trigger('click')

    // Six slots by default (questions per card = 6), each with the whole palette.
    expect(wrapper.findAll('.gg-cset__slot')).toHaveLength(6)

    const blue = SLOT_PALETTE.find(colour => colour.name === 'BLUE')
    await wrapper.find('[aria-label="Slot 1: BLUE"]').trigger('click')

    const emitted = wrapper.emitted('update:settings')?.at(-1)?.[0] as { colours: string[], questionsPerCard: number }
    expect(emitted.colours[0]).toBe(blue?.hex)
    expect(emitted.colours[1]).toBe(SLOT_PALETTE[1]?.hex)
    expect(emitted.questionsPerCard).toBe(6)
  })

  it('takes the number inputs in the settings panel and re-forecasts the pack', async () => {
    const wrapper = mount(CardReadingSetup, { props: { counts }, global })
    await wrapper.find('.gg-setup__settings-toggle').trigger('click')

    await wrapper.find('#gg-cset-per-card').setValue('10')
    await wrapper.find('#gg-cset-turns').setValue('12')

    // 10 per card × 12 turns = 120 questions; 727 ÷ 10 = 72 potential cards.
    expect(wrapper.text()).toContain('12 CARDS · 120 QUESTIONS')
    expect(wrapper.find('[data-forecast="usage"]').text()).toBe('USING 10 × 12 = 120 QUESTIONS OUT OF 727 AVAILABLE')
    expect(wrapper.find('[data-forecast="pack"]').text()).toBe('727 ÷ 10 = 72 POTENTIAL CARDS IN THIS PACK')
    expect(wrapper.findAll('.gg-cset__slot')).toHaveLength(10)

    const emitted = wrapper.emitted('update:settings')?.at(-1)?.[0] as { questionsPerCard: number, turns: number }
    expect(emitted.questionsPerCard).toBe(10)
    expect(emitted.turns).toBe(12)
  })

  it('resets every setting back to the defaults', async () => {
    const wrapper = mount(CardReadingSetup, {
      props: { counts, settings: normaliseCardReadingSettings({ questionsPerCard: 3, turns: 2, difficulty: 'hard' }) },
      global
    })

    expect(wrapper.text()).toContain('2 CARDS · 6 QUESTIONS')
    await wrapper.find('.gg-setup__settings-toggle').trigger('click')
    await button(wrapper, 'RESET TO DEFAULTS').trigger('click')

    expect(wrapper.emitted('reset-settings')).toHaveLength(1)
    const emitted = wrapper.emitted('update:settings')?.at(-1)?.[0] as { questionsPerCard: number, turns: number, difficulty: string }
    expect(emitted.questionsPerCard).toBe(6)
    expect(emitted.turns).toBe(6)
    expect(emitted.difficulty).toBe('all')
    expect(wrapper.text()).toContain('6 CARDS · 36 QUESTIONS')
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
    // 7 turns = 7 cards; 7 questions per card = 49 questions on the table.
    expect(wrapper.text()).toContain('7 CARDS · 49 QUESTIONS')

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
    expect(payload.questionsPerCard).toBe(7)
    expect(payload.turns).toBe(7)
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

describe('card-reading/SettingsPanel.vue', () => {
  it('shows one colour row per question slot with the whole palette', () => {
    const settings = normaliseCardReadingSettings({ questionsPerCard: 3, turns: 2 })
    const wrapper = mount(CardReadingSettingsPanel, {
      props: { settings, available: 727 },
      global
    })

    expect(wrapper.findAll('.gg-cset__slot')).toHaveLength(3)
    expect(wrapper.findAll('[aria-label="Slot 1: RED"]')).toHaveLength(1)
    expect(wrapper.findAll('.gg-cset__slot')[0]?.findAll('.gg-cset__swatch')).toHaveLength(SLOT_PALETTE.length)
    // Slot 1 = red by default → its RED swatch is the pressed one.
    expect(wrapper.find('[aria-label="Slot 1: RED"]').attributes('aria-pressed')).toBe('true')
    expect(wrapper.find('[aria-label="Slot 1: BLUE"]').attributes('aria-pressed')).toBe('false')
  })

  it('emits a colour change for one slot without touching the others', async () => {
    const settings = normaliseCardReadingSettings({ questionsPerCard: 2, colours: ['#F44336', '#2196F3'] })
    const wrapper = mount(CardReadingSettingsPanel, {
      props: { settings, available: 727 },
      global
    })

    await wrapper.find('[aria-label="Slot 2: GREEN"]').trigger('click')

    const patch = wrapper.emitted('change')?.[0]?.[0] as { colours: string[] }
    expect(patch.colours[0]).toBe('#F44336')
    expect(patch.colours[1]).toBe('#4CAF50')
  })

  it('accepts a custom colour from the native colour input', async () => {
    const settings = normaliseCardReadingSettings({ questionsPerCard: 1 })
    const wrapper = mount(CardReadingSettingsPanel, {
      props: { settings, available: 727 },
      global
    })

    const input = wrapper.find('[aria-label="Custom colour for slot 1"]')
    expect(input.attributes('type')).toBe('color')
    await input.setValue('#123456')

    const patch = wrapper.emitted('change')?.at(-1)?.[0] as { colours: string[] }
    expect(patch.colours[0]).toBe('#123456')
  })

  it('emits number changes for questions per card and turns', async () => {
    const settings = defaultCardReadingSettings()
    const wrapper = mount(CardReadingSettingsPanel, {
      props: { settings, available: 727 },
      global
    })

    await wrapper.find('#gg-cset-per-card').setValue('9')
    await wrapper.find('#gg-cset-turns').setValue('4')

    const patches = wrapper.emitted('change')?.map(call => call[0]) as { questionsPerCard?: number, turns?: number }[]
    expect(patches[0]).toEqual({ questionsPerCard: 9 })
    expect(patches[1]).toEqual({ turns: 4 })
  })

  it('shows the pack forecast and the reset button', async () => {
    const settings = normaliseCardReadingSettings({ questionsPerCard: 5, turns: 3 })
    const wrapper = mount(CardReadingSettingsPanel, {
      props: { settings, available: 727 },
      global
    })

    expect(wrapper.find('[data-forecast="usage"]').text()).toBe('USING 5 × 3 = 15 QUESTIONS OUT OF 727 AVAILABLE')
    expect(wrapper.find('[data-forecast="pack"]').text()).toBe('727 ÷ 5 = 145 POTENTIAL CARDS IN THIS PACK')
    expect(wrapper.text()).not.toContain('DECK WILL BE SHORT')

    await wrapper.find('.gg-cset__reset').trigger('click')
    expect(wrapper.emitted('reset')).toHaveLength(1)
  })

  it('warns when the deck asked for is bigger than the bank', () => {
    const settings = normaliseCardReadingSettings({ questionsPerCard: 6, turns: 6 })
    const wrapper = mount(CardReadingSettingsPanel, {
      props: { settings, available: 10 },
      global
    })

    expect(wrapper.text()).toContain('DECK WILL BE SHORT')
    expect(wrapper.find('[data-forecast="pack"]').text()).toBe('10 ÷ 6 = 1 POTENTIAL CARDS IN THIS PACK')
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
