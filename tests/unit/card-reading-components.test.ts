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
  defaultCardReadingPresets,
  defaultCardReadingSettings,
  normaliseCardReadingSettings
} from '../../layers/trivia/app/utils/card-reading-settings'
import type { Card, CardMark, CardQuestion, Question, QuestionDifficulty, QuestionType } from '../../app/types/game'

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
      colours: defaultCardReadingSettings().colours.slice(0, 6),
      // One tag filter per question slot; no tags = any question.
      slotTags: [[], [], [], [], [], []],
      // One optional title per question slot; no title = no label.
      slotTitles: ['', '', '', '', '', '']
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
    expect(wrapper.find('[data-forecast="pack"]').text()).toBe('727 ÷ 6 = 121 POTENTIAL CARDS (MAX 121 TURNS)')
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
    expect(wrapper.find('[data-forecast="pack"]').text()).toBe('727 ÷ 10 = 72 POTENTIAL CARDS (MAX 72 TURNS)')
    expect(wrapper.findAll('.gg-cset__slot')).toHaveLength(10)

    const emitted = wrapper.emitted('update:settings')?.at(-1)?.[0] as { questionsPerCard: number, turns: number }
    expect(emitted.questionsPerCard).toBe(10)
    expect(emitted.turns).toBe(12)
  })

  it('clamps turns down to what the pack can build', async () => {
    const wrapper = mount(CardReadingSetup, { props: { counts: { all: 10, easy: 2, medium: 4, hard: 4 } }, global })
    await wrapper.find('.gg-setup__settings-toggle').trigger('click')

    // 10 questions ÷ 6 per card = 1 turn max; asking for 20 tops out there.
    await wrapper.find('#gg-cset-turns').setValue('20')

    const emitted = wrapper.emitted('update:settings')?.at(-1)?.[0] as { turns: number }
    expect(emitted.turns).toBe(1)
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
    expect(wrapper.find('[data-forecast="pack"]').text()).toBe('727 ÷ 5 = 145 POTENTIAL CARDS (MAX 145 TURNS)')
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
    expect(wrapper.find('[data-forecast="pack"]').text()).toBe('10 ÷ 6 = 1 POTENTIAL CARDS (MAX 1 TURNS)')
  })

  it('caps the turns input at floor(available ÷ per card) — no fixed 50-turn cap', async () => {
    const wrapper = mount(CardReadingSettingsPanel, {
      props: { settings: normaliseCardReadingSettings({ questionsPerCard: 6, turns: 6 }), available: 727 },
      global
    })

    expect(wrapper.find('#gg-cset-turns').attributes('max')).toBe('121')
    expect(wrapper.find('[data-max-turns]').text()).toContain('MAX 121 TURNS')

    // 2 per card → 363 turns, well past the old 50 ceiling: the pack sets the max.
    await wrapper.setProps({ settings: normaliseCardReadingSettings({ questionsPerCard: 2, turns: 6 }) })
    expect(wrapper.find('#gg-cset-turns').attributes('max')).toBe('363')
    expect(wrapper.find('[data-max-turns]').text()).toContain('MAX 363 TURNS')
  })
})

/** Synthetic mixed bank for the tag-filter UI tests. */
function mixedQuestionBank(): Question[] {
  const make = (
    id: string,
    tags: string[],
    difficulty: QuestionDifficulty = 'easy',
    type: QuestionType = 'open'
  ): Question => ({
    id,
    question: `Question ${id}?`,
    answer: `Answer ${id}`,
    difficulty,
    type,
    options: type === 'multiple-choice' ? ['A', 'B', 'C', `Answer ${id}`] : null,
    tags,
    color: '#4CAF50'
  })

  return [
    make('f1', ['friends', 'season 1']),
    make('f2', ['friends', 'season 1'], 'hard', 'multiple-choice'),
    make('f3', ['friends', 'season 2'], 'medium'),
    make('b1', ['bbt', 'season 1'], 'easy', 'multiple-choice'),
    make('b2', ['bbt', 'season 1'], 'hard'),
    make('b3', ['bbt', 'season 2'], 'medium', 'multiple-choice')
  ]
}

describe('card-reading/SettingsPanel.vue — presets, tag filters, drag reorder', () => {
  const bank = mixedQuestionBank()

  it('offers the built-in presets in the selector and emits apply-preset', async () => {
    const wrapper = mount(CardReadingSettingsPanel, {
      props: {
        settings: defaultCardReadingSettings(),
        available: bank.length,
        presets: defaultCardReadingPresets(),
        activePresetId: 'friends-6'
      },
      global
    })

    const select = wrapper.find('#gg-cset-preset')
    const options = wrapper.findAll('option').map(option => option.text())
    expect(options).toContain('FRIENDS TRIVIA 6')
    expect(options).toContain('FRIENDS TRIVIA 10')
    expect(options).toContain('MIXED TRIVIA 6')
    expect((select.element as HTMLSelectElement).value).toBe('friends-6')

    await select.setValue('mixed-6')
    expect(wrapper.emitted('apply-preset')).toEqual([['mixed-6']])
  })

  it('saves the current settings under a typed preset name', async () => {
    const wrapper = mount(CardReadingSettingsPanel, {
      props: { settings: defaultCardReadingSettings(), available: bank.length, presets: defaultCardReadingPresets() },
      global
    })

    await wrapper.find('#gg-cset-preset-name').setValue('Sunday Night')
    await wrapper.find('.gg-cset__preset-save').trigger('click')

    expect(wrapper.emitted('save-preset')).toEqual([['Sunday Night']])
  })

  it('offers DELETE PRESET only for a saved preset, not a built-in', async () => {
    const custom = {
      id: 'custom-mine',
      name: 'Mine',
      builtIn: false,
      settings: defaultCardReadingSettings()
    }
    const withCustom = mount(CardReadingSettingsPanel, {
      props: {
        settings: defaultCardReadingSettings(),
        available: bank.length,
        presets: [...defaultCardReadingPresets(), custom],
        activePresetId: 'custom-mine'
      },
      global
    })
    await withCustom.find('.gg-cset__preset-delete').trigger('click')
    expect(withCustom.emitted('delete-preset')).toEqual([['custom-mine']])

    const builtIn = mount(CardReadingSettingsPanel, {
      props: {
        settings: defaultCardReadingSettings(),
        available: bank.length,
        presets: defaultCardReadingPresets(),
        activePresetId: 'friends-6'
      },
      global
    })
    expect(builtIn.find('.gg-cset__preset-delete').exists()).toBe(false)
  })

  it('assigns tags to a slot (multi-select, AND logic) and clears them again', async () => {
    const wrapper = mount(CardReadingSettingsPanel, {
      props: { settings: normaliseCardReadingSettings({ questionsPerCard: 2 }), available: bank.length, questions: bank },
      global
    })

    // Tags offered come from the bank: series + difficulty + format categories.
    expect(wrapper.text()).toContain('SERIES')
    expect(wrapper.find('[aria-label="Slot 1 tag friends"]').exists()).toBe(true)
    expect(wrapper.find('[aria-label="Slot 1 tag hard"]').exists()).toBe(true)
    expect(wrapper.find('[aria-label="Slot 1 tag bbt"]').exists()).toBe(true)

    await wrapper.find('[aria-label="Slot 1 tag friends"]').trigger('click')
    let patch = wrapper.emitted('change')?.at(-1)?.[0] as { slotTags: string[][] }
    expect(patch.slotTags[0]).toEqual(['friends'])

    // Slot 2 has its own filter — toggling it does not touch slot 1.
    await wrapper.find('[aria-label="Slot 2 tag bbt"]').trigger('click')
    patch = wrapper.emitted('change')?.at(-1)?.[0] as { slotTags: string[][] }
    expect(patch.slotTags[0]).toEqual([])
    expect(patch.slotTags[1]).toEqual(['bbt'])
  })

  it('shows the slot tag filter on the summary and removes a tag when tapped again', async () => {
    const settings = normaliseCardReadingSettings({
      questionsPerCard: 1,
      slotTags: [['friends', 'season 1']]
    })
    const wrapper = mount(CardReadingSettingsPanel, {
      props: { settings, available: bank.length, questions: bank },
      global
    })

    expect(wrapper.find('.gg-cset__tagpick-summary').text()).toBe('TAGS: FRIENDS + SEASON 1')
    expect(wrapper.find('[aria-label="Slot 1 tag friends"]').attributes('aria-pressed')).toBe('true')

    await wrapper.find('[aria-label="Slot 1 tag friends"]').trigger('click')
    const patch = wrapper.emitted('change')?.at(-1)?.[0] as { slotTags: string[][] }
    expect(patch.slotTags[0]).toEqual(['season 1'])
  })

  it('counts each slot off the bank and forecasts with the combined filters', () => {
    const settings = normaliseCardReadingSettings({
      questionsPerCard: 2,
      turns: 1,
      slotTags: [['friends'], ['bbt']]
    })
    const wrapper = mount(CardReadingSettingsPanel, {
      props: { settings, available: bank.length, questions: bank },
      global
    })

    const counts = wrapper.findAll('.gg-cset__slot-count').map(node => node.text())
    expect(counts).toEqual(['3 MATCHES', '3 MATCHES'])
    // Union of friends + bbt = all 6 questions; 2 × 1 = 2 used.
    expect(wrapper.find('[data-forecast="usage"]').text()).toBe('USING 2 × 1 = 2 QUESTIONS OUT OF 6 AVAILABLE')
    expect(wrapper.find('[data-forecast="pack"]').text()).toBe('6 ÷ 2 = 3 POTENTIAL CARDS (MAX 3 TURNS)')
  })

  it('reorders slots by drag-and-drop (dragstart → drop)', async () => {
    const wrapper = mount(CardReadingSettingsPanel, {
      props: { settings: normaliseCardReadingSettings({ questionsPerCard: 3 }), available: bank.length, questions: bank },
      global
    })

    const slots = wrapper.findAll('.gg-cset__slot')
    expect(slots).toHaveLength(3)

    await slots[0]?.trigger('dragstart')
    await slots[2]?.trigger('drop')

    expect(wrapper.emitted('reorder')).toEqual([[0, 2]])
  })

  it('reorders slots with the move buttons (touch/keyboard fallback) and clamps the ends', async () => {
    const wrapper = mount(CardReadingSettingsPanel, {
      props: { settings: normaliseCardReadingSettings({ questionsPerCard: 3 }), available: bank.length, questions: bank },
      global
    })

    await wrapper.find('[aria-label="Move slot 1 later"]').trigger('click')
    await wrapper.find('[aria-label="Move slot 3 earlier"]').trigger('click')
    expect(wrapper.emitted('reorder')).toEqual([[0, 1], [2, 1]])

    expect(wrapper.find('[aria-label="Move slot 1 earlier"]').attributes('disabled')).toBeDefined()
    expect(wrapper.find('[aria-label="Move slot 3 later"]').attributes('disabled')).toBeDefined()
  })
})

describe('card-reading/Setup.vue — presets, tags, draggable slots', () => {
  const bank = mixedQuestionBank()

  it('applies a preset from the selector: deck, slot colours and tag filters all load', async () => {
    const wrapper = mount(CardReadingSetup, {
      props: { counts: { all: 6, easy: 2, medium: 2, hard: 2 }, questions: bank, presets: defaultCardReadingPresets() },
      global
    })
    await wrapper.find('.gg-setup__settings-toggle').trigger('click')

    await wrapper.find('#gg-cset-preset').setValue('friends-10')

    expect(wrapper.emitted('preset-applied')).toEqual([['friends-10']])
    const emitted = wrapper.emitted('update:settings')?.at(-1)?.[0] as { questionsPerCard: number, slotTags: string[][] }
    expect(emitted.questionsPerCard).toBe(10)
    expect(emitted.slotTags.slice(0, 10)).toEqual(Array.from({ length: 10 }, () => ['friends']))
    expect(wrapper.findAll('.gg-cset__slot')).toHaveLength(10)
  })

  it('emits save-preset and delete-preset from the settings panel', async () => {
    const wrapper = mount(CardReadingSetup, {
      props: {
        counts: { all: 6, easy: 2, medium: 2, hard: 2 },
        questions: bank,
        presets: [...defaultCardReadingPresets(), { id: 'custom-mine', name: 'Mine', builtIn: false, settings: defaultCardReadingSettings() }],
        activePresetId: 'custom-mine'
      },
      global
    })
    await wrapper.find('.gg-setup__settings-toggle').trigger('click')

    await wrapper.find('#gg-cset-preset-name').setValue('Mine')
    await wrapper.find('.gg-cset__preset-save').trigger('click')
    expect(wrapper.emitted('save-preset')).toEqual([['Mine']])

    await wrapper.find('.gg-cset__preset-delete').trigger('click')
    expect(wrapper.emitted('delete-preset')).toEqual([['custom-mine']])
  })

  it('moves a slot with its colour and tag filter when reordered', async () => {
    const settings = normaliseCardReadingSettings({
      questionsPerCard: 2,
      colours: ['#111111', '#222222'],
      slotTags: [['friends'], ['bbt']]
    })
    const wrapper = mount(CardReadingSetup, {
      props: { counts: { all: 6, easy: 2, medium: 2, hard: 2 }, settings, questions: bank },
      global
    })
    await wrapper.find('.gg-setup__settings-toggle').trigger('click')

    await wrapper.find('[aria-label="Move slot 1 later"]').trigger('click')

    const emitted = wrapper.emitted('update:settings')?.at(-1)?.[0] as { colours: string[], slotTags: string[][] }
    expect(emitted.colours.slice(0, 2)).toEqual(['#222222', '#111111'])
    expect(emitted.slotTags.slice(0, 2)).toEqual([['bbt'], ['friends']])
    // A hand-edit takes the table off any saved preset.
    expect(wrapper.emitted('preset-applied')?.at(-1)).toEqual([null])
  })

  it('carries the slot tag filters into the start payload', async () => {
    const settings = normaliseCardReadingSettings({
      questionsPerCard: 2,
      turns: 1,
      slotTags: [['friends', 'season 1'], ['bbt']]
    })
    const wrapper = mount(CardReadingSetup, {
      props: { counts: { all: 6, easy: 2, medium: 2, hard: 2 }, settings, questions: bank },
      global
    })

    await wrapper.find('form').trigger('submit')

    const payload = wrapper.emitted('start')?.[0]?.[0] as { slotTags: string[][] }
    expect(payload.slotTags).toEqual([['friends', 'season 1'], ['bbt']])
  })

  it('forecasts with the tag filters when the bank is given', async () => {
    const settings = normaliseCardReadingSettings({
      questionsPerCard: 2,
      turns: 2,
      slotTags: [['friends'], ['bbt']]
    })
    const wrapper = mount(CardReadingSetup, {
      props: { counts: { all: 6, easy: 2, medium: 2, hard: 2 }, settings, questions: bank },
      global
    })

    expect(wrapper.text()).toContain('2 CARDS · 4 QUESTIONS')
    await wrapper.find('.gg-setup__settings-toggle').trigger('click')
    expect(wrapper.find('[data-forecast="usage"]').text()).toBe('USING 2 × 2 = 4 QUESTIONS OUT OF 6 AVAILABLE')
  })
})

describe('card-reading — question slot titles (optional label per slot)', () => {
  const bank = mixedQuestionBank()

  it('shows a title input on every slot row and emits change with the new title', async () => {
    const wrapper = mount(CardReadingSettingsPanel, {
      props: { settings: normaliseCardReadingSettings({ questionsPerCard: 2 }), available: bank.length, questions: bank },
      global
    })

    const input = wrapper.find('[aria-label="Slot 1 title"]')
    expect(input.exists()).toBe(true)
    expect(wrapper.find('[aria-label="Slot 2 title"]').exists()).toBe(true)
    expect((input.element as HTMLInputElement).value).toBe('')

    await input.setValue('Season 1-2')

    const patch = wrapper.emitted('change')?.at(-1)?.[0] as { slotTitles: string[] }
    expect(patch.slotTitles.slice(0, 2)).toEqual(['Season 1-2', ''])
  })

  it('keeps a typed space while the field still has focus, then shows the trimmed title on blur', async () => {
    const wrapper = mount(CardReadingSetup, {
      props: { counts: { all: 6, easy: 2, medium: 2, hard: 2 }, questions: bank },
      global
    })
    await wrapper.find('.gg-setup__settings-toggle').trigger('click')

    const input = wrapper.find('[aria-label="Slot 1 title"]')
    // Typing word-by-word: the space must survive until the next word lands.
    await input.setValue('Season ')
    expect((input.element as HTMLInputElement).value).toBe('Season ')
    await input.setValue('Season 1-2')
    expect((input.element as HTMLInputElement).value).toBe('Season 1-2')

    const patch = wrapper.emitted('update:settings')?.at(-1)?.[0] as { slotTitles: string[] }
    expect(patch.slotTitles[0]).toBe('Season 1-2')

    // The stored title is clean; blur leaves the field showing it.
    await input.trigger('blur')
    expect((input.element as HTMLInputElement).value).toBe('Season 1-2')
  })

  it('does not keep a stale draft on screen after the slot is reordered', async () => {
    const settings = normaliseCardReadingSettings({
      questionsPerCard: 2,
      slotTitles: ['Season 1-2', 'Hard Questions']
    })
    const wrapper = mount(CardReadingSetup, {
      props: { counts: { all: 6, easy: 2, medium: 2, hard: 2 }, settings, questions: bank },
      global
    })
    await wrapper.find('.gg-setup__settings-toggle').trigger('click')

    await wrapper.find('[aria-label="Slot 1 title"]').setValue('Season 1-2 extra')
    await wrapper.find('[aria-label="Move slot 1 later"]').trigger('click')

    // Slot 1's title moved to slot 2; slot 1 now holds the old slot 2 title —
    // the released draft must not stay stuck on the first field.
    const inputs = wrapper.findAll('.gg-cset__title-input')
    expect((inputs[0]?.element as HTMLInputElement).value).toBe('Hard Questions')
    expect((inputs[1]?.element as HTMLInputElement).value).toBe('Season 1-2 extra')
  })

  it('shows the stored title in its slot input', () => {
    const settings = normaliseCardReadingSettings({
      questionsPerCard: 2,
      slotTitles: ['Season 1-2', 'Hard Questions']
    })
    const wrapper = mount(CardReadingSettingsPanel, {
      props: { settings, available: bank.length },
      global
    })

    expect((wrapper.find('[aria-label="Slot 1 title"]').element as HTMLInputElement).value).toBe('Season 1-2')
    expect((wrapper.find('[aria-label="Slot 2 title"]').element as HTMLInputElement).value).toBe('Hard Questions')
  })

  it('carries slot titles into the start payload, the settings update and a reorder', async () => {
    const settings = normaliseCardReadingSettings({
      questionsPerCard: 2,
      turns: 1,
      slotTitles: ['Season 1-2', 'Hard Questions']
    })
    const wrapper = mount(CardReadingSetup, {
      props: { counts: { all: 6, easy: 2, medium: 2, hard: 2 }, settings, questions: bank },
      global
    })

    await wrapper.find('form').trigger('submit')
    const payload = wrapper.emitted('start')?.[0]?.[0] as { slotTitles: string[] }
    expect(payload.slotTitles).toEqual(['Season 1-2', 'Hard Questions'])

    await wrapper.find('.gg-setup__settings-toggle').trigger('click')
    await wrapper.find('[aria-label="Slot 1 title"]').setValue('Mixed')
    const patch = wrapper.emitted('update:settings')?.at(-1)?.[0] as { slotTitles: string[] }
    expect(patch.slotTitles.slice(0, 2)).toEqual(['Mixed', 'Hard Questions'])

    // Drag-free reorder (move buttons) takes the title with its slot.
    await wrapper.find('[aria-label="Move slot 1 later"]').trigger('click')
    const moved = wrapper.emitted('update:settings')?.at(-1)?.[0] as { slotTitles: string[] }
    expect(moved.slotTitles.slice(0, 2)).toEqual(['Hard Questions', 'Mixed'])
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
