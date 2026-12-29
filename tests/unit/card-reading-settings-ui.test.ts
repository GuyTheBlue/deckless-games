// @vitest-environment nuxt
/**
 * Card-reading deck UX — the card-based setup flow.
 *
 * Runs in the Nuxt test environment so the real UButton / UInput / UCard /
 * UBadge / UModal components resolve (they are auto-imported, aliased to
 * #build/ui/* — impossible to mount in plain happy-dom).
 *
 * Covers the flow Batman asked for:
 *   1. TEMPLATES     — the first screen: one card per template (hard defaults)
 *                      and per saved deck, plus MAKE YOUR OWN; narrowed by TAG
 *                      and searched by name/description (never by game type).
 *   2. DECK CARD     — the deck as a card made of section rows: TITLE,
 *                      DESCRIPTION, QUESTIONS, PLAYERS, GAME STYLE. Tap a row,
 *                      its overlay dialog opens, edit, SAVE — the deck card
 *                      behind it shows the new value.
 *   3. TRAIL         — HOME › DECKS › <deck> › <section> shows where you are
 *                      and walks back a step at a time.
 * Plus the dialogs' own behaviour (slot colours/tags/titles/reorder/forecast,
 * play style, players draft, name clashes) and the autosave rules: a custom
 * deck is written back in place when a section closes, a hard default never
 * changes (only the table's seats do).
 */
import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import CardReadingDeckPicker from '../../app/components/card-reading/DeckPicker.vue'
import CardReadingDeckView from '../../app/components/card-reading/DeckView.vue'
import CardReadingQuestionsDialog from '../../app/components/card-reading/QuestionsDialog.vue'
import CardReadingSetup from '../../app/components/card-reading/Setup.vue'
import type { CardReadingSetupPayload } from '../../app/components/card-reading/Setup.vue'
import { SLOT_PALETTE } from '../../layers/trivia/app/utils/card-reading'
import {
  defaultCardReadingDecks,
  defaultCardReadingSettings,
  normaliseCardReadingSettings
} from '../../layers/trivia/app/utils/card-reading-settings'
import type { CardReadingDeck, CardReadingSettings } from '../../layers/trivia/app/utils/card-reading-settings'
import type { Question } from '../../app/types/game'

/** Synthetic mixed bank for the tag-filter + forecast tests. */
function mixedQuestionBank(): Question[] {
  const make = (
    id: string,
    tags: string[],
    difficulty: 'easy' | 'medium' | 'hard' = 'easy',
    type: 'open' | 'multiple-choice' = 'open'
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

const bank = mixedQuestionBank()

function customDeck(
  id: string,
  name: string,
  patch: Partial<CardReadingSettings> = {},
  description = ''
): CardReadingDeck {
  return {
    id,
    name,
    description,
    mode: 'card-reading',
    isDefault: false,
    settings: normaliseCardReadingSettings({ ...defaultCardReadingSettings(), ...patch }),
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000
  }
}

const fridayDeck = customDeck('custom-friday-night', 'Friday Night', {}, 'season 1-3, hard questions')

/* -------------------------------------------------------------------------- */
/* DOM helpers — UModal teleports its content into document.body               */
/* -------------------------------------------------------------------------- */

/** The newest element in the document matching `selector` (dialogs linger). */
function dialogEl<T extends HTMLElement>(selector: string): T {
  const all = Array.from(document.querySelectorAll(selector))
  const el = all[all.length - 1] as T | undefined
  if (!el) throw new Error(`no dialog element matching "${selector}"`)
  return el
}

async function typeInDialog(selector: string, value: string) {
  const el = dialogEl<HTMLInputElement>(selector)
  el.value = value
  el.dispatchEvent(new Event('input'))
  await nextTick()
}

async function clickDialog(selector: string) {
  dialogEl<HTMLButtonElement>(selector).click()
  await nextTick()
}

async function clickIn(root: HTMLElement, selector: string) {
  const el = root.querySelector(selector) as HTMLElement | null
  if (!el) throw new Error(`no element matching "${selector}" inside the dialog`)
  el.click()
  await nextTick()
}

function dialogButtonDisabled(selector: string): boolean {
  return dialogEl<HTMLButtonElement>(selector).disabled
}

function dialogText(selector: string): string {
  return (dialogEl<HTMLElement>(selector).textContent ?? '').trim()
}

/* -------------------------------------------------------------------------- */
/* Mount helpers                                                              */
/* -------------------------------------------------------------------------- */

/** Mount the template picker (the first screen of the flow). */
async function mountPicker(props: Record<string, unknown> = {}) {
  return mountSuspended(CardReadingDeckPicker, {
    props: {
      decks: defaultCardReadingDecks(),
      activeDeckId: null,
      ...props
    }
  })
}

/** Mount one deck's card view. */
async function mountDeckView(props: Record<string, unknown> = {}) {
  const deck = (props.deck as CardReadingDeck | undefined) ?? defaultCardReadingDecks()[0]!
  return mountSuspended(CardReadingDeckView, {
    props: {
      deck,
      settings: deck.settings,
      decks: defaultCardReadingDecks(),
      available: 727,
      section: null,
      ...props
    }
  })
}

/** Mount the setup flow. */
async function mountSetup(props: Record<string, unknown> = {}) {
  return mountSuspended(CardReadingSetup, {
    props: {
      counts: { all: 727, easy: 182, medium: 240, hard: 305 },
      settings: defaultCardReadingSettings(),
      decks: defaultCardReadingDecks(),
      activeDeckId: null,
      ...props
    }
  })
}

/** Click DEAL THE CARDS and confirm the deal dialog's CONTINUE. */
async function dealCards(wrapper: Awaited<ReturnType<typeof mountSetup>>) {
  await wrapper.find('[aria-label="Deal the cards"]').trigger('click')
  await nextTick()
  clickDialog('[data-deal-continue]')
  await nextTick()
}

/**
 * Do what the page does with the setup flow's emits: mirror the settings and
 * the active deck back in as props, so the flow can move on.
 */
async function echo(wrapper: Awaited<ReturnType<typeof mountSetup>>) {
  const settings = wrapper.emitted('update:settings')?.at(-1)?.[0] as CardReadingSettings | undefined
  const applied = wrapper.emitted('deck-applied')?.at(-1)?.[0] as string | null | undefined
  const patch: Record<string, unknown> = {}
  if (settings) patch.settings = normaliseCardReadingSettings(settings)
  if (applied !== undefined) patch.activeDeckId = applied
  await wrapper.setProps(patch)
  await nextTick()
}

/** Mount the QUESTIONS section dialog straight open. */
async function mountQuestionsDialog(settingsPatch: Record<string, unknown> = {}, props: Record<string, unknown> = {}) {
  const wrapper = await mountSuspended(CardReadingQuestionsDialog, {
    props: {
      open: true,
      settings: normaliseCardReadingSettings(settingsPatch),
      questions: bank,
      available: bank.length,
      ...props
    }
  })
  await nextTick()
  return wrapper
}

/** The newest questions dialog's body (dialogs linger in document.body). */
function questionsBody(): HTMLElement {
  return dialogEl<HTMLElement>('.gg-qdlg__body')
}

/* -------------------------------------------------------------------------- */
/* 1 · TEMPLATES                                                              */
/* -------------------------------------------------------------------------- */

describe('card-reading templates — the picker', () => {
  it('lists every template as a card: name, description, tags, summary and meta', async () => {
    const wrapper = await mountPicker()

    expect(wrapper.find('.gg-pick__heading').text()).toBe('PICK A TEMPLATE')
    expect(wrapper.findAll('[data-deck]')).toHaveLength(4)
    expect(wrapper.text()).toContain('FRIENDS TRIVIA 6')
    expect(wrapper.text()).toContain('FRIENDS TRIVIA 10')
    expect(wrapper.text()).toContain('MIXED TRIVIA 6')
    expect(wrapper.text()).toContain('FRIENDS TRIVIA — MULTIPLE CHOICE')

    const friendsCard = wrapper.find('[data-deck="friends-6"]')
    expect(friendsCard.text()).toContain('Six cards, six questions each — all Friends.')
    expect(friendsCard.text()).toContain('6 PER CARD · 6 TURNS · ALL')
    expect(friendsCard.text()).toContain('HARD DEFAULT · SHIPS WITH THE GAME')
    expect(friendsCard.findAll('.gg-pick__tag').map(node => node.text())).toEqual(['friends'])
    expect(wrapper.find('[data-deck="mixed-6"]').findAll('.gg-pick__tag').map(node => node.text())).toEqual(['mixed'])

    // Defaults are marked DEFAULT and dashed; every card opens (one tap target).
    expect(wrapper.findAll('.gg-pick__card--default')).toHaveLength(4)
    expect(friendsCard.text()).toContain('DEFAULT')
    expect(wrapper.find('[aria-label="Open Friends Trivia 6"]').exists()).toBe(true)
    // MAKE YOUR OWN is its own card.
    expect(wrapper.find('[aria-label="Make your own deck"]').exists()).toBe(true)
  })

  it('is the first screen — no game-type step, and no deck card until a template is picked', async () => {
    const wrapper = await mountPicker()

    expect(wrapper.findAll('[data-gametype]')).toHaveLength(0)
    expect(wrapper.text()).not.toContain('GAME TYPE')
    expect(wrapper.find('.gg-deck').exists()).toBe(false)
  })

  it('tapping a template opens it — the picker never deals cards itself', async () => {
    const wrapper = await mountPicker()

    await wrapper.find('[aria-label="Open Friends Trivia 10"]').trigger('click')

    expect(wrapper.emitted('pick')).toEqual([['friends-10']])
    expect(wrapper.emitted('play')).toBeUndefined()
  })

  it('narrows the list by TAG — the deck\'s own tags, never a game type', async () => {
    const wrapper = await mountPicker()

    const chips = wrapper.findAll('[data-deck-tag-filter]')
    expect(chips.map(node => node.attributes('data-deck-tag-filter'))).toEqual(['all', 'friends', 'mixed'])

    await wrapper.find('[data-deck-tag-filter="friends"]').trigger('click')
    expect(wrapper.findAll('[data-deck]').map(node => node.attributes('data-deck')))
      .toEqual(['friends-6', 'friends-10', 'friends-trivia-mc'])

    await wrapper.find('[data-deck-tag-filter="mixed"]').trigger('click')
    expect(wrapper.findAll('[data-deck]').map(node => node.attributes('data-deck'))).toEqual(['mixed-6'])

    await wrapper.find('[data-deck-tag-filter="all"]').trigger('click')
    expect(wrapper.findAll('[data-deck]')).toHaveLength(4)
  })

  it('searches name, description and summary; an empty result shows the empty state', async () => {
    const wrapper = await mountPicker({ decks: [...defaultCardReadingDecks(), fridayDeck] })

    const search = wrapper.find('#gg-pick-search')
    await search.setValue('friday')
    expect(wrapper.findAll('[data-deck]')).toHaveLength(1)
    expect(wrapper.text()).toContain('FRIDAY NIGHT')

    // Description text is searchable too.
    await search.setValue('season 1-3, hard')
    expect(wrapper.findAll('[data-deck]')).toHaveLength(1)
    expect(wrapper.text()).toContain('FRIDAY NIGHT')

    // Summary text is searchable too ("10 per card" only matches Friends 10).
    await search.setValue('10 per card')
    expect(wrapper.findAll('[data-deck]')).toHaveLength(1)
    expect(wrapper.text()).toContain('FRIENDS TRIVIA 10')

    await search.setValue('nothing-like-this')
    expect(wrapper.findAll('[data-deck]')).toHaveLength(0)
    expect(wrapper.find('[data-decks-empty]').exists()).toBe(true)
  })

  it('splits SYSTEM decks from YOUR DECKS — headed groups, different borders, DEFAULT vs CUSTOM', async () => {
    const wrapper = await mountPicker({ decks: [...defaultCardReadingDecks(), fridayDeck] })

    // Two headed groups: the shipped templates, then the player's own decks.
    const groups = wrapper.findAll('[data-deck-group]')
    expect(groups.map(group => group.attributes('data-deck-group'))).toEqual(['system', 'custom'])
    expect(wrapper.find('[data-deck-group="system"] .gg-pick__group-heading').text()).toBe('SYSTEM DECKS')
    expect(wrapper.find('[data-deck-group="custom"] .gg-pick__group-heading').text()).toBe('YOUR DECKS')

    // A system deck sits in the system group, carries DEFAULT + the --default class.
    const systemCard = wrapper.find('[data-deck="friends-6"]')
    expect(wrapper.find('[data-deck-group="system"] [data-deck="friends-6"]').exists()).toBe(true)
    expect(systemCard.classes()).toContain('gg-pick__card--default')
    expect(systemCard.classes()).not.toContain('gg-pick__card--custom')
    expect(systemCard.find('.gg-pick__badges').text()).toContain('DEFAULT')

    // The player's deck sits in the custom group, carries CUSTOM + the --custom class.
    const customCard = wrapper.find('[data-deck="custom-friday-night"]')
    expect(wrapper.find('[data-deck-group="custom"] [data-deck="custom-friday-night"]').exists()).toBe(true)
    expect(customCard.classes()).toContain('gg-pick__card--custom')
    expect(customCard.classes()).not.toContain('gg-pick__card--default')
    expect(customCard.find('.gg-pick__badges').text()).toContain('CUSTOM')
  })

  it('drops the YOUR DECKS group when the player has none (and a group a filter hides)', async () => {
    const wrapper = await mountPicker()
    expect(wrapper.find('[data-deck-group="custom"]').exists()).toBe(false)

    const withCustom = await mountPicker({ decks: [...defaultCardReadingDecks(), fridayDeck] })
    await withCustom.find('[data-deck-tag-filter="friends"]').trigger('click')
    expect(withCustom.findAll('[data-deck]').map(node => node.attributes('data-deck')))
      .toEqual(['friends-6', 'friends-10', 'friends-trivia-mc'])
    expect(withCustom.find('[data-deck-group="custom"]').exists()).toBe(false)
  })

  it('marks the deck the table is on as ACTIVE', async () => {
    const wrapper = await mountPicker({ activeDeckId: 'friends-6' })

    const card = wrapper.find('[data-deck="friends-6"]')
    expect(card.text()).toContain('ACTIVE')
    expect(card.classes()).toContain('gg-pick__card--active')
    expect(wrapper.find('[data-deck="mixed-6"]').classes()).not.toContain('gg-pick__card--active')
  })

  it('MAKE YOUR OWN opens the new-deck dialog: empty name blocks SAVE, a name emits new-deck', async () => {
    const wrapper = await mountPicker()

    await wrapper.find('[aria-label="Make your own deck"]').trigger('click')
    await nextTick()

    expect(dialogEl<HTMLInputElement>('#gg-name-input').value).toBe('')
    expect(dialogButtonDisabled('.gg-name__save')).toBe(true)

    await typeInDialog('#gg-name-input', 'Sunday Night')
    await typeInDialog('#gg-name-desc-input', 'season 1-3, hard questions')
    expect(dialogButtonDisabled('.gg-name__save')).toBe(false)
    await clickDialog('.gg-name__save')

    expect(wrapper.emitted('new-deck')).toEqual([[{ name: 'Sunday Night', description: 'season 1-3, hard questions' }]])
  })

  it('refuses a new deck named after a hard default', async () => {
    const wrapper = await mountPicker()

    await wrapper.find('[aria-label="Make your own deck"]').trigger('click')
    await nextTick()
    await typeInDialog('#gg-name-input', 'Friends Trivia 6')

    expect(document.querySelector('[data-name-clash]')).toBeTruthy()
    expect(dialogButtonDisabled('.gg-name__save')).toBe(true)
    await clickDialog('.gg-name__save')
    expect(wrapper.emitted('new-deck')).toBeUndefined()
  })

  it('warns when the typed name replaces an existing custom deck', async () => {
    const wrapper = await mountPicker({ decks: [...defaultCardReadingDecks(), fridayDeck] })

    await wrapper.find('[aria-label="Make your own deck"]').trigger('click')
    await nextTick()
    await typeInDialog('#gg-name-input', 'Friday Night')

    expect(document.querySelector('[data-name-replace]')).toBeTruthy()
  })
})

/* -------------------------------------------------------------------------- */
/* 2 · THE DECK CARD — one card, a section per row                            */
/* -------------------------------------------------------------------------- */

describe('card-reading deck card — the deck as a card of sections', () => {
  it('shows one row per section: title, description, questions, players, game style', async () => {
    const wrapper = await mountDeckView()

    expect(wrapper.attributes('data-deck-card')).toBe('friends-6')
    const rows = wrapper.findAll('[data-section]')
    expect(rows.map(node => node.attributes('data-section')))
      .toEqual(['title', 'description', 'questions', 'players', 'style'])

    // The title block is the deck name in the title font — never a "TITLE" label.
    expect(wrapper.find('[data-section="title"]').text()).toBe('FRIENDS TRIVIA 6')
    expect(wrapper.find('[data-section="description"]').text()).toContain('Six cards, six questions each — all Friends.')
    expect(wrapper.find('[data-section="questions"]').text()).toContain('6 PER CARD · 6 TURNS · ALL')
    expect(wrapper.find('[data-section="questions"]').text()).toContain('ALL SLOTS: FRIENDS')
    expect(wrapper.find('[data-section="players"]').text()).toContain('1 PLAYER')
    expect(wrapper.find('[data-section="players"]').text()).toContain('SOLO RUN')
    expect(wrapper.find('[data-section="style"]').text()).toContain('ONE FOR ONE')

    // The whole deck in one line: what it will deal.
    expect(wrapper.find('[data-deck-summary]').text()).toBe('6 CARDS · 36 QUESTIONS · MAX 121 TURNS')
  })

  it('lists per-slot tag filters and the play style on their rows', async () => {
    const settings = normaliseCardReadingSettings({
      questionsPerCard: 2,
      turns: 1,
      gameType: 'free-play',
      playerOrder: 'ascending',
      slotTags: [['friends'], ['bbt']]
    })
    const deck = customDeck('custom-split', 'Split', settings, 'two sets')
    const wrapper = await mountDeckView({ deck, settings, decks: [...defaultCardReadingDecks(), deck] })

    expect(wrapper.find('[data-section="questions"]').text()).toContain('2 PER CARD · 1 TURN · ALL')
    expect(wrapper.find('[data-section="questions"]').text()).toContain('Q1: FRIENDS · Q2: BBT')
    expect(wrapper.find('[data-section="style"]').text()).toContain('FREE PLAY')
    expect(wrapper.find('[data-section="style"]').text()).toContain('PLAYER ORDER: A → Z')
  })

  it('every editable row is a tap target that opens its overlay', async () => {
    const wrapper = await mountDeckView({ deck: fridayDeck, settings: fridayDeck.settings, decks: [...defaultCardReadingDecks(), fridayDeck] })

    expect(wrapper.find('[aria-label="Edit title"]').exists()).toBe(true)
    expect(wrapper.find('[aria-label="Edit description"]').exists()).toBe(true)
    expect(wrapper.find('[aria-label="Edit questions"]').exists()).toBe(true)
    expect(wrapper.find('[aria-label="Edit players"]').exists()).toBe(true)
    expect(wrapper.find('[aria-label="Edit game style"]').exists()).toBe(true)

    await wrapper.find('[data-section="questions"]').trigger('click')
    expect(wrapper.emitted('update:section')).toEqual([['questions']])

    await wrapper.find('[data-section="players"]').trigger('click')
    expect(wrapper.emitted('update:section')?.at(-1)).toEqual(['players'])
  })

  it('warns when the deck asks for more cards than the bank can build', async () => {
    const wrapper = await mountDeckView({ available: 10 })

    expect(wrapper.find('[data-deck-short]').exists()).toBe(true)
    expect(wrapper.find('[data-deck-short]').text()).toContain('THIS DECK WILL BE SHORT')
    expect(wrapper.find('[data-deck-summary]').text()).toBe('1 CARD · 6 QUESTIONS · MAX 1 TURN')
  })

  it('PLAY on the deck card deals with what is on the card', async () => {
    const wrapper = await mountDeckView()

    await wrapper.find('[aria-label="Deal the cards"]').trigger('click')

    expect(wrapper.emitted('play')).toHaveLength(1)
  })

  it('the multiple-choice deck is labelled OPEN MULTIPLE CHOICE and prints what it is', async () => {
    const mc = defaultCardReadingDecks()[3]!
    const wrapper = await mountDeckView({ deck: mc, settings: mc.settings })

    expect(wrapper.find('[aria-label="Deal the cards"]').text()).toBe('OPEN MULTIPLE CHOICE')
    expect(wrapper.find('[data-section="questions"]').text()).toContain('CLASSIC MULTIPLE CHOICE QUIZ')
    expect(wrapper.find('[data-deck-summary]').exists()).toBe(false)
  })

  it('the GAME STYLE row prints how many answers a card takes (single vs multiple)', async () => {
    const one = customDeck('custom-one', 'One Answer', { answersPerCard: 'single' })
    const single = await mountDeckView({ deck: one, settings: one.settings, decks: [...defaultCardReadingDecks(), one] })
    expect(single.find('[data-section="style"]').text()).toContain('ONE ANSWER PER CARD')
    expect(single.find('[data-section="style"]').attributes('data-answers-per-card')).toBe('single')

    const many = customDeck('custom-many', 'Many Answers', { answersPerCard: 'multiple' })
    const multiple = await mountDeckView({ deck: many, settings: many.settings, decks: [...defaultCardReadingDecks(), many] })
    expect(multiple.find('[data-section="style"]').text()).toContain('MULTIPLE ANSWERS PER CARD')
    expect(multiple.find('[data-section="style"]').attributes('data-answers-per-card')).toBe('multiple')
  })
})

/* -------------------------------------------------------------------------- */
/* 2b · CLEAN CARD LAYOUT — content only, hover/tap a block to edit           */
/* -------------------------------------------------------------------------- */

describe('card-reading deck card — clean card layout', () => {
  it('prints content only: no MY DECK / TEMPLATE badge, no TITLE label, no EDIT chevron', async () => {
    const custom = customDeck('custom-clean', 'Clean Card')
    const wrapper = await mountDeckView({ deck: custom, settings: custom.settings, decks: [...defaultCardReadingDecks(), custom] })
    const text = wrapper.find('.gg-deck').text()

    expect(text).not.toContain('MY DECK')
    expect(text).not.toContain('TEMPLATE')
    expect(text).not.toContain('EDIT ›')
    expect(wrapper.find('.gg-deck__section-label').exists()).toBe(false)
    expect(wrapper.find('[data-section="title"]').text()).toBe('CLEAN CARD')
  })

  it('draws the questions block as skeleton lines — one per slot, each starting with its colour dot', async () => {
    const wrapper = await mountDeckView()
    const lines = wrapper.findAll('[data-section="questions"] .gg-deck__line')

    expect(lines).toHaveLength(6)
    expect(lines.every(line => line.find('.gg-deck__dot').exists())).toBe(true)
    expect(lines[0]?.find('.gg-deck__dot').attributes('style')).toContain('#F44336')
    expect(lines[1]?.find('.gg-deck__dot').attributes('style')).toContain('#2196F3')
    // The bars are abstract — no question text ever printed on the card.
    expect(wrapper.find('[data-section="questions"]').text()).not.toContain('?')
  })

  it('shows players as seat icons with the count', async () => {
    const four = customDeck('custom-four-icons', 'Four Up', { playerMode: 'group', playerCount: 4 })
    const wrapper = await mountDeckView({ deck: four, settings: four.settings, decks: [...defaultCardReadingDecks(), four] })
    const players = wrapper.find('[data-section="players"]')

    expect(players.findAll('.gg-deck__seat')).toHaveLength(4)
    expect(players.text()).toContain('4 PLAYERS')
  })

  it('prints the device count and the deck tags as read-only facts (not buttons)', async () => {
    const wrapper = await mountDeckView()

    expect(wrapper.find('[data-device-count]').text()).toBe('1 DEVICE')
    expect(wrapper.find('[data-device-count]').element.tagName).toBe('P')
    expect(wrapper.find('[data-deck-tags]').findAll('.gg-deck__tag').map(node => node.text())).toEqual(['friends'])
    expect(wrapper.find('[data-deck-tags]').element.tagName).toBe('P')
  })

  it('every block is its own tap target and opens its own dialog', async () => {
    const custom = customDeck('custom-blocks', 'Blocks')
    const wrapper = await mountDeckView({ deck: custom, settings: custom.settings, decks: [...defaultCardReadingDecks(), custom] })

    for (const id of ['title', 'description', 'questions', 'players', 'style'] as const) {
      const block = wrapper.find(`button[data-section="${id}"]`)
      expect(block.exists()).toBe(true)
      expect(block.classes()).toContain('gg-deck__block')
      await block.trigger('click')
      expect(wrapper.emitted('update:section')?.at(-1)).toEqual([id])
    }
  })
})

describe('card-reading deck card — the section dialogs', () => {
  it('TITLE: the overlay edits the deck name and SAVE emits update-deck', async () => {
    const wrapper = await mountDeckView({
      deck: fridayDeck,
      settings: fridayDeck.settings,
      decks: [...defaultCardReadingDecks(), fridayDeck],
      section: 'title'
    })
    await nextTick()

    expect(dialogEl<HTMLInputElement>('#gg-deck-title-input').value).toBe('Friday Night')
    await typeInDialog('#gg-deck-title-input', '  Saturday   Night ')
    await clickDialog('.gg-fldlg__save')

    expect(wrapper.emitted('update-deck')).toEqual([[{ name: 'Saturday Night', description: 'season 1-3, hard questions' }]])
    // The overlay closes — the deck card behind it shows the new name.
    expect(wrapper.emitted('update:section')?.at(-1)).toEqual([null])
  })

  it('TITLE: refuses a name that belongs to a hard default (SAVE disabled, nothing emitted)', async () => {
    const wrapper = await mountDeckView({
      deck: fridayDeck,
      settings: fridayDeck.settings,
      decks: [...defaultCardReadingDecks(), fridayDeck],
      section: 'title'
    })
    await nextTick()

    await typeInDialog('#gg-deck-title-input', 'Friends Trivia 6')

    expect(dialogEl('[data-field-error]').textContent).toContain('HARD DEFAULT')
    expect(dialogButtonDisabled('.gg-fldlg__save')).toBe(true)
    await clickDialog('.gg-fldlg__save')
    expect(wrapper.emitted('update-deck')).toBeUndefined()
  })

  it('DESCRIPTION: the overlay edits the one-liner and SAVE emits update-deck', async () => {
    const wrapper = await mountDeckView({
      deck: fridayDeck,
      settings: fridayDeck.settings,
      decks: [...defaultCardReadingDecks(), fridayDeck],
      section: 'description'
    })
    await nextTick()

    expect(dialogEl<HTMLInputElement>('#gg-deck-description-input').value).toBe('season 1-3, hard questions')
    await typeInDialog('#gg-deck-description-input', '  weekend   warm-up ')
    await clickDialog('.gg-fldlg__save')

    expect(wrapper.emitted('update-deck')).toEqual([[{ name: 'Friday Night', description: 'weekend warm-up' }]])
  })

  it('QUESTIONS: the overlay edits questions per card, turns and difficulty; SAVE emits the patch', async () => {
    const mine = customDeck('custom-mine', 'Mine')
    const wrapper = await mountDeckView({
      deck: mine,
      settings: mine.settings,
      decks: [...defaultCardReadingDecks(), mine],
      section: 'questions',
      questions: [],
      available: 727
    })
    await nextTick()

    await typeInDialog('#gg-qdlg-per-card', '4')
    expect(dialogText('[data-forecast="usage"]')).toContain('USING 4 × 6')
    await typeInDialog('#gg-qdlg-turns', '3')
    await clickDialog('.gg-qdlg__save')

    const patch = wrapper.emitted('change')?.at(-1)?.[0] as CardReadingSettings
    expect(patch.questionsPerCard).toBe(4)
    expect(patch.turns).toBe(3)
    expect(wrapper.emitted('update:section')?.at(-1)).toEqual([null])
  })

  it('PLAYERS: the overlay edits count, names and colours; SAVE emits the player half', async () => {
    const wrapper = await mountDeckView({ section: 'players' })
    await nextTick()

    expect(dialogText('[data-player-count]')).toContain('1 PLAYER')
    await clickDialog('[aria-label="More players"]')
    expect(dialogText('[data-player-count]')).toContain('2 PLAYERS')

    await typeInDialog('#gg-pdlg-name-1', '  Alice ')
    await typeInDialog('#gg-pdlg-name-2', 'Bob')
    await clickDialog('[aria-label="Player 1: BLUE"]')
    const custom = dialogEl<HTMLInputElement>('[aria-label="Custom colour for player 2"]')
    custom.value = '#00ff88'
    custom.dispatchEvent(new Event('change'))
    await nextTick()

    await clickDialog('[aria-label="Save players"]')
    await nextTick()

    const changed = wrapper.emitted('change')?.at(-1)?.[0] as {
      playerCount: number
      playerMode: string
      playerNames: string[]
      playerColours: string[]
    }
    expect(changed.playerCount).toBe(2)
    expect(changed.playerMode).toBe('group')
    expect(changed.playerNames.slice(0, 2)).toEqual(['Alice', 'Bob'])
    expect(changed.playerColours.slice(0, 2)).toEqual([SLOT_PALETTE[1]?.hex, '#00FF88'])
    expect(wrapper.emitted('update:section')?.at(-1)).toEqual([null])
  })

  it('PLAYERS: CANCEL throws the draft away — nothing is emitted', async () => {
    const wrapper = await mountDeckView({ section: 'players' })
    await nextTick()

    await clickDialog('[aria-label="More players"]')
    await typeInDialog('#gg-pdlg-name-1', 'Ghost')
    await clickDialog('[aria-label="Cancel player settings"]')

    expect(wrapper.emitted('change')).toBeUndefined()
  })

  it('PLAYERS: the row reads the seats the deck plays with', async () => {
    const four = customDeck('custom-four', 'Four Up', { playerMode: 'group', playerCount: 4 })
    const wrapper = await mountDeckView({ deck: four, settings: four.settings, decks: [...defaultCardReadingDecks(), four] })

    expect(wrapper.find('[data-section="players"]').text()).toContain('4 PLAYERS')
  })

  it('GAME STYLE: the overlay edits play style, turn order and reader; SAVE emits the patch', async () => {
    const mine = customDeck('custom-mine', 'Mine', { playerMode: 'group', playerCount: 3 })
    const wrapper = await mountDeckView({
      deck: mine,
      settings: mine.settings,
      decks: [...defaultCardReadingDecks(), mine],
      section: 'style'
    })
    await nextTick()

    expect(dialogEl('[data-game-type="one-for-one"]').className).toContain('gg-sdlg__choice--on')
    await clickDialog('[data-game-type="free-play"]')
    await clickDialog('[data-player-order="ascending"]')
    await clickDialog('[data-reader-mode="stay"]')
    await clickDialog('.gg-sdlg__save')

    expect(wrapper.emitted('change')).toEqual([[{ gameType: 'free-play', playerOrder: 'ascending', answersPerCard: 'single' }]])
    expect(wrapper.emitted('reader-mode')).toEqual([['stay']])
    expect(wrapper.emitted('update:section')?.at(-1)).toEqual([null])
  })

  it('GAME STYLE: the ANSWERS PER CARD toggle emits the chosen value (single / multiple)', async () => {
    const mine = customDeck('custom-mine', 'Mine')
    const wrapper = await mountDeckView({
      deck: mine,
      settings: mine.settings,
      decks: [...defaultCardReadingDecks(), mine],
      section: 'style'
    })
    await nextTick()

    // Defaults to ONE ANSWER PER CARD; MULTIPLE is the alternative.
    expect(dialogEl('[data-answers-per-card="single"]').className).toContain('gg-sdlg__choice--on')
    expect(dialogEl('[data-answers-per-card="multiple"]').className).not.toContain('gg-sdlg__choice--on')

    await clickDialog('[data-answers-per-card="multiple"]')
    expect(dialogEl('[data-answers-per-card="multiple"]').className).toContain('gg-sdlg__choice--on')
    await clickDialog('.gg-sdlg__save')

    const patch = wrapper.emitted('change')?.at(-1)?.[0] as Partial<CardReadingSettings>
    expect(patch.answersPerCard).toBe('multiple')
    // The rest of the style draft is unchanged.
    expect(patch.gameType).toBe('one-for-one')
    expect(patch.playerOrder).toBe('default')
  })

  it('GAME STYLE: CANCEL throws the answers-per-card draft away', async () => {
    const mine = customDeck('custom-mine', 'Mine')
    const wrapper = await mountDeckView({
      deck: mine,
      settings: mine.settings,
      decks: [...defaultCardReadingDecks(), mine],
      section: 'style'
    })
    await nextTick()

    await clickDialog('[data-answers-per-card="multiple"]')
    await clickDialog('.gg-sdlg__cancel')

    expect(wrapper.emitted('change')).toBeUndefined()
  })
})

describe('card-reading deck card — hard defaults, copy, duplicate, delete', () => {
  it('a hard default is read-only: its rows are not tap targets, COPY & EDIT is the way out', async () => {
    const wrapper = await mountDeckView()

    expect(wrapper.find('[data-locked]').exists()).toBe(true)
    expect(wrapper.find('[data-locked]').text()).toContain('CANNOT BE ALTERED')

    for (const id of ['title', 'description', 'questions', 'style']) {
      expect(wrapper.find(`button[data-section="${id}"]`).exists()).toBe(false)
    }
    // Seats belong to the table, not the template — PLAYERS stays editable.
    expect(wrapper.find('button[data-section="players"]').exists()).toBe(true)

    expect(wrapper.find('[aria-label="Delete deck"]').exists()).toBe(false)
    expect(wrapper.find('[aria-label="Copy deck and edit"]').exists()).toBe(true)
  })

  it('COPY & EDIT opens the copy dialog prefilled; confirming emits copy-deck with the source id', async () => {
    const wrapper = await mountDeckView()

    await wrapper.find('[aria-label="Copy deck and edit"]').trigger('click')
    await nextTick()

    expect(dialogEl<HTMLInputElement>('#gg-name-input').value).toBe('Friends Trivia 6 COPY')
    expect(dialogEl<HTMLInputElement>('#gg-name-desc-input').value).toBe('Six cards, six questions each — all Friends.')

    await typeInDialog('#gg-name-desc-input', 'My own Friends deck')
    await clickDialog('.gg-name__save')

    expect(wrapper.emitted('copy-deck')).toEqual([['friends-6', { name: 'Friends Trivia 6 COPY', description: 'My own Friends deck' }]])
  })

  it('DUPLICATE on a custom deck seeds "<name> COPY" and emits copy-deck', async () => {
    const wrapper = await mountDeckView({
      deck: fridayDeck,
      settings: fridayDeck.settings,
      decks: [...defaultCardReadingDecks(), fridayDeck]
    })

    expect(wrapper.find('[aria-label="Duplicate deck"]').exists()).toBe(true)
    await wrapper.find('[aria-label="Duplicate deck"]').trigger('click')
    await nextTick()

    expect(dialogEl<HTMLInputElement>('#gg-name-input').value).toBe('Friday Night COPY')
    await clickDialog('.gg-name__save')

    expect(wrapper.emitted('copy-deck')).toEqual([['custom-friday-night', { name: 'Friday Night COPY', description: 'season 1-3, hard questions' }]])
  })

  it('DELETE asks first, then emits delete-deck; cancel leaves the deck alone', async () => {
    const wrapper = await mountDeckView({
      deck: fridayDeck,
      settings: fridayDeck.settings,
      decks: [...defaultCardReadingDecks(), fridayDeck]
    })

    await wrapper.find('[aria-label="Delete deck"]').trigger('click')
    await nextTick()
    expect(wrapper.emitted('delete-deck')).toBeUndefined()
    await clickDialog('.gg-deck__confirm-cancel')
    expect(wrapper.emitted('delete-deck')).toBeUndefined()

    await wrapper.find('[aria-label="Delete deck"]').trigger('click')
    await nextTick()
    await clickDialog('.gg-deck__confirm-yes')
    expect(wrapper.emitted('delete-deck')).toHaveLength(1)
  })
})

/* -------------------------------------------------------------------------- */
/* 3 · THE QUESTIONS SECTION DIALOG (slot editor)                             */
/* -------------------------------------------------------------------------- */

describe('questions dialog — slots, colours, titles, tags, reorder, forecast', () => {
  it('shows one slot row per question on the card, with the whole palette', async () => {
    await mountQuestionsDialog({ questionsPerCard: 3, turns: 2 })
    const body = questionsBody()

    expect(body.querySelectorAll('.gg-qdlg__slot')).toHaveLength(3)
    const firstRow = body.querySelectorAll('.gg-qdlg__slot')[0]!
    expect(firstRow.querySelectorAll('.gg-qdlg__swatch')).toHaveLength(SLOT_PALETTE.length)

    const red = dialogEl('[aria-label="Slot 1: RED"]')
    expect(red.getAttribute('aria-pressed')).toBe('true')
    expect(red.className).toContain('gg-swatch--on')
    const blue = dialogEl('[aria-label="Slot 1: BLUE"]')
    expect(blue.getAttribute('aria-pressed')).toBe('false')
    expect(blue.className).not.toContain('gg-swatch--on')
  })

  it('picks a colour for one slot without touching the others', async () => {
    const wrapper = await mountQuestionsDialog({
      questionsPerCard: 2,
      colours: ['#F44336', '#2196F3']
    })

    await clickIn(questionsBody(), '[aria-label="Slot 2: GREEN"]')
    await clickDialog('.gg-qdlg__save')

    const patch = wrapper.emitted('save')?.[0]?.[0] as CardReadingSettings
    expect(patch.colours[0]).toBe('#F44336')
    expect(patch.colours[1]).toBe('#4CAF50')
  })

  it('accepts a custom colour from the native colour input', async () => {
    const wrapper = await mountQuestionsDialog({ questionsPerCard: 1 })

    const input = dialogEl<HTMLInputElement>('[aria-label="Custom colour for slot 1"]')
    expect(input.getAttribute('type')).toBe('color')
    input.value = '#123456'
    input.dispatchEvent(new Event('change'))
    await nextTick()

    await clickDialog('.gg-qdlg__save')
    const patch = wrapper.emitted('save')?.at(-1)?.[0] as CardReadingSettings
    expect(patch.colours[0]).toBe('#123456')
  })

  it('emits number changes for questions per card and turns', async () => {
    const wrapper = await mountQuestionsDialog()

    await typeInDialog('#gg-qdlg-per-card', '9')
    await typeInDialog('#gg-qdlg-turns', '4')
    await clickDialog('.gg-qdlg__save')

    const patch = wrapper.emitted('save')?.[0]?.[0] as CardReadingSettings
    expect(patch.questionsPerCard).toBe(9)
    expect(patch.turns).toBe(4)
  })

  it('shows the pack forecast and the turns ceiling', async () => {
    await mountQuestionsDialog({ questionsPerCard: 5, turns: 3 }, { questions: [], available: 727 })
    const body = questionsBody()

    expect((body.querySelector('[data-forecast="usage"]')?.textContent ?? '').trim())
      .toBe('USING 5 × 3 = 15 QUESTIONS OUT OF 727 AVAILABLE')
    expect((body.querySelector('[data-forecast="pack"]')?.textContent ?? '').trim())
      .toBe('727 ÷ 5 = 145 POTENTIAL CARDS (MAX 145 TURNS)')
    expect((body.querySelector('[data-max-turns]')?.textContent ?? '').trim()).toContain('MAX 145 TURNS')
    expect(body.textContent).not.toContain('DECK WILL BE SHORT')
  })

  it('warns when the deck asked for is bigger than the bank', async () => {
    await mountQuestionsDialog({ questionsPerCard: 6, turns: 6 }, { questions: [], available: 10 })
    const body = questionsBody()

    expect(body.textContent).toContain('DECK WILL BE SHORT')
    expect((body.querySelector('[data-forecast="pack"]')?.textContent ?? '').trim())
      .toBe('10 ÷ 6 = 1 POTENTIAL CARDS (MAX 1 TURNS)')
  })

  it('caps the turns input at floor(available ÷ per card) — no fixed 50-turn cap', async () => {
    await mountQuestionsDialog({ questionsPerCard: 6, turns: 6 }, { questions: [], available: 727 })
    const body = questionsBody()

    expect(dialogEl<HTMLInputElement>('#gg-qdlg-turns').getAttribute('max')).toBe('121')
    expect((body.querySelector('[data-max-turns]')?.textContent ?? '').trim()).toContain('MAX 121 TURNS')

    await typeInDialog('#gg-qdlg-per-card', '2')
    expect(dialogEl<HTMLInputElement>('#gg-qdlg-turns').getAttribute('max')).toBe('363')
    expect((questionsBody().querySelector('[data-max-turns]')?.textContent ?? '').trim()).toContain('MAX 363 TURNS')
  })

  it('assigns tags to a slot (multi-select, AND logic) and clears them again', async () => {
    const wrapper = await mountQuestionsDialog({ questionsPerCard: 2 })

    await clickIn(questionsBody(), '[aria-label="Slot 1 tag filter"]')
    // Sections start collapsed — reveal the PACK + DIFFICULTY axes first.
    await clickIn(questionsBody(), '[data-tag-section-toggle="pack"]')
    await clickIn(questionsBody(), '[data-tag-section-toggle="difficulty"]')
    expect(questionsBody().textContent).toContain('PACK')
    expect(questionsBody().querySelector('[aria-label="Slot 1 tag friends"]')).toBeTruthy()
    expect(questionsBody().querySelector('[aria-label="Slot 1 tag hard"]')).toBeTruthy()
    expect(questionsBody().querySelector('[aria-label="Slot 1 tag bbt"]')).toBeTruthy()

    await clickIn(questionsBody(), '[aria-label="Slot 1 tag friends"]')
    // Slot 2 has its own filter — toggling it does not touch slot 1.
    await clickIn(questionsBody(), '[aria-label="Slot 2 tag filter"]')
    await clickIn(questionsBody(), '[data-tag-section-toggle="pack"]')
    await clickIn(questionsBody(), '[aria-label="Slot 2 tag bbt"]')
    await clickDialog('.gg-qdlg__save')

    const patch = wrapper.emitted('save')?.at(-1)?.[0] as CardReadingSettings
    expect(patch.slotTags[0]).toEqual(['friends'])
    expect(patch.slotTags[1]).toEqual(['bbt'])
  })

  it('hides the episode and name identification tags from the filter picker', async () => {
    const withEpisodeTags: Question[] = [{
      ...bank[0]!,
      tags: ['friends', 'season 1', 'friends-s1e1', 'the-pilot', 'weddings'],
      season_number: 1,
      episode_number: 1,
      episode_name: 'The Pilot'
    }]
    await mountQuestionsDialog({ questionsPerCard: 1 }, { questions: withEpisodeTags, available: 1 })

    await clickIn(questionsBody(), '[aria-label="Slot 1 tag filter"]')
    const body = questionsBody()

    // The 7 filter axes only — episode + name stay identification tags.
    expect(body.textContent).toContain('PACK')
    expect(body.textContent).toContain('SEASON')
    expect(body.textContent).toContain('TOPIC')
    expect(body.textContent).not.toContain('EPISODE')
    expect(body.textContent).not.toContain('NAME')
    expect(body.querySelector('[data-tag-section="episode"]')).toBeNull()
    expect(body.querySelector('[data-tag-section="name"]')).toBeNull()

    // Open every section and confirm the identification tags are not inside.
    for (const axis of ['pack', 'season', 'topic', 'difficulty', 'format']) {
      await clickIn(questionsBody(), `[data-tag-section-toggle="${axis}"]`)
    }
    expect(body.querySelector('[aria-label="Slot 1 tag friends-s1e1"]')).toBeNull()
    expect(body.querySelector('[aria-label="Slot 1 tag the-pilot"]')).toBeNull()
    // The real filter tags are still offered.
    expect(body.querySelector('[aria-label="Slot 1 tag friends"]')).toBeTruthy()
    expect(body.querySelector('[aria-label="Slot 1 tag weddings"]')).toBeTruthy()
  })

  it('opens each tag section collapsed and reveals its tags on a click', async () => {
    await mountQuestionsDialog({ questionsPerCard: 1 })
    await clickIn(questionsBody(), '[aria-label="Slot 1 tag filter"]')
    const body = questionsBody()

    // Collapsed by default: headers only, not one tag button on screen.
    const toggles = [...body.querySelectorAll('[data-tag-section-toggle]')]
    expect(toggles.length).toBeGreaterThan(0)
    for (const toggle of toggles) expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(body.querySelectorAll('.gg-qdlg__tag')).toHaveLength(0)

    // Expanding one section shows only that section's tags.
    await clickIn(questionsBody(), '[data-tag-section-toggle="pack"]')
    expect(body.querySelector('[data-tag-section-toggle="pack"]').getAttribute('aria-expanded')).toBe('true')
    expect(body.querySelectorAll('.gg-qdlg__tag').length).toBeGreaterThan(0)
    expect(body.querySelector('[aria-label="Slot 1 tag friends"]')).toBeTruthy()
    expect(body.querySelector('[aria-label="Slot 1 tag season 1"]')).toBeNull()

    // Tapping the header again hides them.
    await clickIn(questionsBody(), '[data-tag-section-toggle="pack"]')
    expect(body.querySelector('[data-tag-section-toggle="pack"]').getAttribute('aria-expanded')).toBe('false')
    expect(body.querySelectorAll('.gg-qdlg__tag')).toHaveLength(0)
  })

  it('shows only the 7 filter axes — an axis with no tags gets no section', async () => {
    await mountQuestionsDialog({ questionsPerCard: 1 })
    await clickIn(questionsBody(), '[aria-label="Slot 1 tag filter"]')
    const body = questionsBody()

    // The synthetic bank carries pack/season/difficulty/format tags only.
    const sections = [...body.querySelectorAll('[data-tag-section]')].map(node => node.getAttribute('data-tag-section'))
    expect(sections).toEqual(['pack', 'season', 'difficulty', 'format'])
    expect(body.querySelector('[data-tag-section="genre"]')).toBeNull()
    expect(body.querySelector('[data-tag-section="theme"]')).toBeNull()
    expect(body.querySelector('[data-tag-section="topic"]')).toBeNull()
    expect(body.textContent).toContain('PACK (2)')
  })

  it('searches inside an expanded section and hides the tags that miss', async () => {
    await mountQuestionsDialog({ questionsPerCard: 1 })
    await clickIn(questionsBody(), '[aria-label="Slot 1 tag filter"]')
    await clickIn(questionsBody(), '[data-tag-section-toggle="pack"]')

    await typeInDialog('[aria-label="Search pack tags for slot 1"]', 'frie')
    expect(questionsBody().querySelector('[aria-label="Slot 1 tag friends"]')).toBeTruthy()
    expect(questionsBody().querySelector('[aria-label="Slot 1 tag bbt"]')).toBeNull()

    await typeInDialog('[aria-label="Search pack tags for slot 1"]', 'zzz')
    expect(questionsBody().querySelectorAll('.gg-qdlg__tag')).toHaveLength(0)
    expect(questionsBody().textContent).toContain('NO TAGS MATCH')

    // Collapsing the section throws the search away — reopening shows every tag.
    await clickIn(questionsBody(), '[data-tag-section-toggle="pack"]')
    await clickIn(questionsBody(), '[data-tag-section-toggle="pack"]')
    expect(questionsBody().querySelector('[aria-label="Slot 1 tag bbt"]')).toBeTruthy()
  })

  it('shows the selected tags as chips in their category colour', async () => {
    const wrapper = await mountQuestionsDialog({ questionsPerCard: 1, slotTags: [['friends', 'season 1']] })

    const chips = [...questionsBody().querySelectorAll<HTMLElement>('[data-selected-tag]')]
    expect(chips.map(chip => chip.dataset.selectedTag)).toEqual(['friends', 'season 1'])
    expect(chips.map(chip => chip.dataset.category)).toEqual(['pack', 'season'])
    expect(chips[0]!.style.getPropertyValue('--chip-colour').toUpperCase()).toBe('#F44336')
    expect(chips[1]!.style.getPropertyValue('--chip-colour').toUpperCase()).toBe('#2196F3')

    // Clicking a chip is the quick remove — the toggle says so straight away.
    ;(chips[0] as HTMLElement).click()
    await nextTick()
    expect(dialogEl('[aria-label="Slot 1 tag filter"]').textContent?.trim()).toBe('TAGS: SEASON 1')

    await clickDialog('.gg-qdlg__save')
    const patch = wrapper.emitted('save')?.at(-1)?.[0] as CardReadingSettings
    expect(patch.slotTags[0]).toEqual(['season 1'])
  })

  it('shows the slot tag filter on the toggle, removes a tag and clears the lot', async () => {
    const wrapper = await mountQuestionsDialog({ questionsPerCard: 1, slotTags: [['friends', 'season 1']] })

    expect(dialogEl('[aria-label="Slot 1 tag filter"]').textContent?.trim()).toBe('TAGS: FRIENDS + SEASON 1')

    await clickIn(questionsBody(), '[aria-label="Slot 1 tag filter"]')
    await clickIn(questionsBody(), '[data-tag-section-toggle="pack"]')
    expect(dialogEl('[aria-label="Slot 1 tag friends"]').getAttribute('aria-pressed')).toBe('true')

    // Tapping a tag again drops it; the toggle says so straight away.
    await clickIn(questionsBody(), '[aria-label="Slot 1 tag friends"]')
    expect(dialogEl('[aria-label="Slot 1 tag filter"]').textContent?.trim()).toBe('TAGS: SEASON 1')

    // Clear the lot → the slot deals from any question again.
    await clickIn(questionsBody(), '[aria-label="Clear tags for slot 1"]')
    expect(dialogEl('[aria-label="Slot 1 tag filter"]').textContent?.trim()).toBe('TAGS: ANY')

    await clickDialog('.gg-qdlg__save')
    const patch = wrapper.emitted('save')?.at(-1)?.[0] as CardReadingSettings
    expect(patch.slotTags[0]).toEqual([])
  })

  it('counts each slot off the bank and forecasts with the combined filters', async () => {
    await mountQuestionsDialog({
      questionsPerCard: 2,
      turns: 1,
      slotTags: [['friends'], ['bbt']]
    })
    const body = questionsBody()

    const counts = [...body.querySelectorAll('.gg-qdlg__slot-count')].map(node => (node.textContent ?? '').trim())
    expect(counts).toEqual(['3 MATCHES', '3 MATCHES'])
    expect((body.querySelector('[data-forecast="usage"]')?.textContent ?? '').trim())
      .toBe('USING 2 × 1 = 2 QUESTIONS OUT OF 6 AVAILABLE')
    expect((body.querySelector('[data-forecast="pack"]')?.textContent ?? '').trim())
      .toBe('6 ÷ 2 = 3 POTENTIAL CARDS (MAX 3 TURNS)')
  })

  it('reorders slots with the move buttons (touch/keyboard fallback) and clamps the ends', async () => {
    const wrapper = await mountQuestionsDialog({ questionsPerCard: 3 })

    expect(dialogEl<HTMLButtonElement>('[aria-label="Move slot 1 earlier"]').disabled).toBe(true)
    expect(dialogEl<HTMLButtonElement>('[aria-label="Move slot 3 later"]').disabled).toBe(true)

    await clickIn(questionsBody(), '[aria-label="Move slot 1 later"]')
    await clickDialog('.gg-qdlg__save')

    const patch = wrapper.emitted('save')?.[0]?.[0] as CardReadingSettings
    expect(patch.colours.slice(0, 3)).toEqual(['#2196F3', '#F44336', '#4CAF50'])
  })

  it('reorders slots by drag-and-drop (dragstart → drop) — the slot moves as one unit', async () => {
    const wrapper = await mountQuestionsDialog({
      questionsPerCard: 3,
      slotTags: [['friends'], ['bbt'], []],
      slotTitles: ['First', 'Second', 'Third']
    })

    const slots = [...questionsBody().querySelectorAll('.gg-qdlg__slot')]
    expect(slots).toHaveLength(3)
    slots[0]!.dispatchEvent(new Event('dragstart'))
    slots[2]!.dispatchEvent(new Event('drop'))
    await nextTick()
    await clickDialog('.gg-qdlg__save')

    const patch = wrapper.emitted('save')?.[0]?.[0] as CardReadingSettings
    expect(patch.slotTags.slice(0, 3)).toEqual([['bbt'], [], ['friends']])
    expect(patch.slotTitles.slice(0, 3)).toEqual(['Second', 'Third', 'First'])
  })

  it('keeps a typed space in a slot title while typing, then trims it on save', async () => {
    const wrapper = await mountQuestionsDialog({ questionsPerCard: 2 })

    const input = dialogEl<HTMLInputElement>('[aria-label="Slot 1 title"]')
    expect(input.value).toBe('')

    input.value = 'Season '
    input.dispatchEvent(new Event('input'))
    await nextTick()
    expect(input.value).toBe('Season ')

    input.value = 'Season 1-2 '
    input.dispatchEvent(new Event('input'))
    await nextTick()
    expect(input.value).toBe('Season 1-2 ')

    await clickDialog('.gg-qdlg__save')
    const patch = wrapper.emitted('save')?.at(-1)?.[0] as CardReadingSettings
    expect(patch.slotTitles.slice(0, 2)).toEqual(['Season 1-2', ''])
  })

  it('CANCEL throws the draft away — nothing is emitted', async () => {
    const wrapper = await mountQuestionsDialog({ questionsPerCard: 2 })

    await clickIn(questionsBody(), '[aria-label="Slot 1: GREEN"]')
    await clickDialog('.gg-qdlg__cancel')

    expect(wrapper.emitted('save')).toBeUndefined()
    expect(wrapper.emitted('update:open')?.at(-1)).toEqual([false])
  })
})

/* -------------------------------------------------------------------------- */
/* 4 · THE FLOW — templates → deck card → play                                */
/* -------------------------------------------------------------------------- */

describe('card-reading setup flow — templates, deck card, trail, play', () => {
  it('opens on the template picker with the trail at HOME › DECKS', async () => {
    const wrapper = await mountSetup()

    expect(wrapper.findAll('[data-trail]').map(node => node.attributes('data-trail'))).toEqual(['home', 'decks'])
    expect(wrapper.find('[data-trail="home"]').text()).toContain('HOME')
    expect(wrapper.find('.gg-pick').exists()).toBe(true)
    expect(wrapper.find('.gg-deck').exists()).toBe(false)
    // Home is a real link back to the menu.
    expect(wrapper.find('[data-trail="home"] a').attributes('href')).toBe('/')
  })

  it('picking a template applies it and opens the deck card; the trail shows where you are', async () => {
    const wrapper = await mountSetup()

    await wrapper.find('[aria-label="Open Friends Trivia 6"]').trigger('click')
    expect(wrapper.emitted('deck-applied')).toEqual([['friends-6']])
    await echo(wrapper)

    expect(wrapper.find('.gg-deck').exists()).toBe(true)
    expect(wrapper.find('.gg-deck').attributes('data-deck-card')).toBe('friends-6')
    expect(wrapper.findAll('[data-trail]').map(node => node.attributes('data-trail')))
      .toEqual(['home', 'decks', 'deck'])
    expect(wrapper.find('[data-trail="deck"]').text()).toContain('FRIENDS TRIVIA 6')
    expect(wrapper.find('[data-deck-summary]').text()).toContain('6 CARDS · 36 QUESTIONS')
  })

  it('the trail walks back a step at a time: section → deck → templates', async () => {
    const wrapper = await mountSetup({ decks: [...defaultCardReadingDecks(), fridayDeck] })

    await wrapper.find('[aria-label="Open Friday Night"]').trigger('click')
    await echo(wrapper)

    await wrapper.find('[data-section="players"]').trigger('click')
    await nextTick()
    expect(wrapper.findAll('[data-trail]').map(node => node.attributes('data-trail')))
      .toEqual(['home', 'decks', 'deck', 'section'])
    expect(wrapper.find('[data-trail="section"]').text()).toContain('PLAYERS')

    // The deck's name closes the overlay.
    await wrapper.find('[data-trail="deck"] button').trigger('click')
    await nextTick()
    expect(wrapper.findAll('[data-trail]').map(node => node.attributes('data-trail')))
      .toEqual(['home', 'decks', 'deck'])

    // DECKS goes back to the templates; the table stays on its deck.
    await wrapper.find('[data-trail="decks"] button').trigger('click')
    await nextTick()
    expect(wrapper.find('.gg-pick').exists()).toBe(true)
    expect(wrapper.find('[data-deck="custom-friday-night"]').classes()).toContain('gg-pick__card--active')
  })

  it('saving a section on a custom deck autosaves it: table + deck both get the change', async () => {
    const wrapper = await mountSetup({ decks: [...defaultCardReadingDecks(), fridayDeck] })

    await wrapper.find('[aria-label="Open Friday Night"]').trigger('click')
    await echo(wrapper)

    await wrapper.find('[data-section="players"]').trigger('click')
    await nextTick()
    await clickDialog('[aria-label="More players"]')
    await typeInDialog('#gg-pdlg-name-1', 'Alice')
    await clickDialog('[aria-label="Save players"]')
    await nextTick()

    const settings = wrapper.emitted('update:settings')?.at(-1)?.[0] as CardReadingSettings
    expect(settings.playerCount).toBe(2)
    expect(settings.playerMode).toBe('group')
    expect(settings.playerNames.slice(0, 2)).toEqual(['Alice', ''])

    // The deck is written back in place under its own name + description.
    expect(wrapper.emitted('update-deck')?.at(-1))
      .toEqual(['custom-friday-night', { name: 'Friday Night', description: 'season 1-3, hard questions' }])
    // And the table stays on that deck.
    expect(wrapper.emitted('deck-applied')?.at(-1)).toEqual(['custom-friday-night'])
  })

  it('renaming a custom deck from the TITLE section saves it and the trail follows', async () => {
    const wrapper = await mountSetup({ decks: [...defaultCardReadingDecks(), fridayDeck] })

    await wrapper.find('[aria-label="Open Friday Night"]').trigger('click')
    await echo(wrapper)

    await wrapper.find('[data-section="title"]').trigger('click')
    await nextTick()
    expect(dialogEl<HTMLInputElement>('#gg-deck-title-input').value).toBe('Friday Night')

    await typeInDialog('#gg-deck-title-input', 'Saturday Night')
    await clickDialog('.gg-fldlg__save')
    await nextTick()

    expect(wrapper.emitted('update-deck')?.at(-1))
      .toEqual(['custom-friday-night', { name: 'Saturday Night', description: 'season 1-3, hard questions' }])

    await wrapper.setProps({ decks: [...defaultCardReadingDecks(), { ...fridayDeck, name: 'Saturday Night' }] })
    expect(wrapper.find('[data-trail="deck"]').text()).toContain('SATURDAY NIGHT')
    expect(wrapper.find('[data-section="title"]').text()).toContain('SATURDAY NIGHT')
  })

  it('editing players on a hard default keeps the deck selected — seats are the table\'s', async () => {
    const wrapper = await mountSetup()

    await wrapper.find('[aria-label="Open Friends Trivia 6"]').trigger('click')
    await echo(wrapper)
    const appliedBefore = wrapper.emitted('deck-applied')?.length

    await wrapper.find('[data-section="players"]').trigger('click')
    await nextTick()
    await clickDialog('[aria-label="More players"]')
    await clickDialog('[aria-label="Save players"]')
    await nextTick()

    expect((wrapper.emitted('update:settings')?.at(-1)?.[0] as CardReadingSettings).playerCount).toBe(2)
    // No detach, no deck write: a hard default is never altered.
    expect(wrapper.emitted('deck-applied')?.length).toBe(appliedBefore)
    expect(wrapper.emitted('update-deck')).toBeUndefined()
  })

  it('clamps turns down to what the pack can build when a section is saved', async () => {
    const mine = customDeck('custom-mine', 'Mine')
    const wrapper = await mountSetup({
      counts: { all: 10, easy: 2, medium: 4, hard: 4 },
      decks: [...defaultCardReadingDecks(), mine]
    })

    await wrapper.find('[aria-label="Open Mine"]').trigger('click')
    await echo(wrapper)

    await wrapper.find('[data-section="questions"]').trigger('click')
    await nextTick()
    await typeInDialog('#gg-qdlg-turns', '20')
    await clickDialog('.gg-qdlg__save')
    await nextTick()

    const emitted = wrapper.emitted('update:settings')?.at(-1)?.[0] as CardReadingSettings
    expect(emitted.turns).toBe(1)
  })

  it('PLAY on the deck card deals straight away with that deck\'s settings', async () => {
    const wrapper = await mountSetup()

    await wrapper.find('[aria-label="Open Friends Trivia 10"]').trigger('click')
    await echo(wrapper)
    await dealCards(wrapper)

    expect(wrapper.emitted('deck-applied')?.at(-1)).toEqual(['friends-10'])
    const payload = wrapper.emitted('start')?.[0]?.[0] as CardReadingSetupPayload
    expect(payload.players).toEqual([{ name: 'You' }])
    expect(payload.readerMode).toBe('rotate')
    expect(payload.questionsPerCard).toBe(10)
    expect(payload.turns).toBe(10)
    expect(payload.slotTags.slice(0, 10)).toEqual(Array.from({ length: 10 }, () => ['friends']))
    expect(payload.slotTitles.slice(0, 10)).toEqual(Array.from({ length: 10 }, () => ''))
  })

  it('deals the table\'s own seats: a group table deals the saved names', async () => {
    const settings = normaliseCardReadingSettings({
      playerMode: 'group',
      playerCount: 2,
      playerNames: ['Alice', 'Bob'],
      playerColours: ['#111111', '#222222']
    })
    const wrapper = await mountSetup({ settings })

    await wrapper.find('[aria-label="Open Friends Trivia 6"]').trigger('click')
    await echo(wrapper)
    await dealCards(wrapper)

    const payload = wrapper.emitted('start')?.[0]?.[0] as CardReadingSetupPayload
    expect(payload.players).toEqual([{ name: 'Alice' }, { name: 'Bob' }])
  })

  it('PLAY on the multiple-choice deck hands over to the Friends trivia page', async () => {
    const wrapper = await mountSetup()

    await wrapper.find('[aria-label="Open Friends Trivia — Multiple Choice"]').trigger('click')
    await echo(wrapper)

    expect(wrapper.find('[data-section="questions"]').text()).toContain('CLASSIC MULTIPLE CHOICE QUIZ')
    await wrapper.find('[aria-label="Deal the cards"]').trigger('click')

    expect(wrapper.emitted('play-route')).toEqual([['/game/friends-trivia']])
    expect(wrapper.emitted('start')).toBeUndefined()
  })

  it('MAKE YOUR OWN: resets to the defaults, saves the name and opens the new deck', async () => {
    const wrapper = await mountSetup({
      settings: normaliseCardReadingSettings({ questionsPerCard: 3, turns: 2, difficulty: 'hard' })
    })

    await wrapper.find('[aria-label="Make your own deck"]').trigger('click')
    await nextTick()
    await typeInDialog('#gg-name-input', 'Sunday Night')
    await clickDialog('.gg-name__save')
    await nextTick()

    expect(wrapper.emitted('new-deck')).toEqual([[{ name: 'Sunday Night', description: '' }]])
    expect(wrapper.emitted('reset-settings')).toHaveLength(1)
    const emitted = wrapper.emitted('update:settings')?.at(-1)?.[0] as CardReadingSettings
    expect(emitted.questionsPerCard).toBe(6)
    expect(emitted.turns).toBe(6)
    expect(emitted.difficulty).toBe('all')

    // The page saves the deck under that name and selects it → the flow opens it.
    const saved = customDeck('custom-sunday-night', 'Sunday Night')
    await wrapper.setProps({
      decks: [...defaultCardReadingDecks(), saved],
      activeDeckId: 'custom-sunday-night',
      settings: normaliseCardReadingSettings(emitted)
    })
    expect(wrapper.find('.gg-deck').exists()).toBe(true)
    expect(wrapper.find('[data-section="title"]').text()).toContain('SUNDAY NIGHT')
  })

  it('a COPY may not take an existing custom deck\'s name — the copy is a NEW deck', async () => {
    const wrapper = await mountSetup({ decks: [...defaultCardReadingDecks(), fridayDeck] })

    await wrapper.find('[aria-label="Open Friends Trivia 10"]').trigger('click')
    await echo(wrapper)
    await wrapper.find('[aria-label="Copy deck and edit"]').trigger('click')
    await nextTick()
    await typeInDialog('#gg-name-input', 'Friday Night')

    expect(dialogEl('[data-name-replace]').textContent).toContain('PICK ANOTHER')
    expect(dialogButtonDisabled('.gg-name__save')).toBe(true)
  })

  it('COPY & EDIT on a hard default copies it under a new name', async () => {
    const wrapper = await mountSetup()

    await wrapper.find('[aria-label="Open Friends Trivia 10"]').trigger('click')
    await echo(wrapper)
    await wrapper.find('[aria-label="Copy deck and edit"]').trigger('click')
    await nextTick()
    await typeInDialog('#gg-name-input', 'My Friends Ten')
    await clickDialog('.gg-name__save')
    await nextTick()

    expect(wrapper.emitted('copy-deck'))
      .toEqual([['friends-10', { name: 'My Friends Ten', description: 'Ten cards, ten questions each — the long Friends night.' }]])
    const emitted = wrapper.emitted('update:settings')?.at(-1)?.[0] as CardReadingSettings
    expect(emitted.questionsPerCard).toBe(10)
  })

  it('deleting a custom deck drops it and returns to the templates', async () => {
    const wrapper = await mountSetup({ decks: [...defaultCardReadingDecks(), fridayDeck] })

    await wrapper.find('[aria-label="Open Friday Night"]').trigger('click')
    await echo(wrapper)

    await wrapper.find('[aria-label="Delete deck"]').trigger('click')
    await nextTick()
    await clickDialog('.gg-deck__confirm-yes')
    await nextTick()

    expect(wrapper.emitted('delete-deck')).toEqual([['custom-friday-night']])

    // The page drops the deck → the flow falls back to the template picker.
    await wrapper.setProps({ activeDeckId: null })
    expect(wrapper.find('.gg-pick').exists()).toBe(true)
  })

  it('the GAME STYLE toggle sets answers per card and DEAL THE CARDS carries it into the deal', async () => {
    const wrapper = await mountSetup({ decks: [...defaultCardReadingDecks(), fridayDeck] })

    await wrapper.find('[aria-label="Open Friday Night"]').trigger('click')
    await echo(wrapper)

    await wrapper.find('[data-section="style"]').trigger('click')
    await nextTick()
    await clickDialog('[data-answers-per-card="multiple"]')
    await clickDialog('.gg-sdlg__save')
    await nextTick()

    const settings = wrapper.emitted('update:settings')?.at(-1)?.[0] as CardReadingSettings
    expect(settings.answersPerCard).toBe('multiple')
    expect(wrapper.emitted('update-deck')?.at(-1)?.[0]).toBe('custom-friday-night')

    // The page mirrors the edit back: settings AND the deck that was just autosaved.
    await echo(wrapper)
    await wrapper.setProps({
      decks: [...defaultCardReadingDecks(), { ...fridayDeck, settings: normaliseCardReadingSettings(settings) }]
    })
    await nextTick()

    // The deck card behind the dialog prints the new value.
    expect(wrapper.find('[data-section="style"]').text()).toContain('MULTIPLE ANSWERS PER CARD')

    await dealCards(wrapper)
    const payload = wrapper.emitted('start')?.at(-1)?.[0] as Record<string, unknown>
    expect(payload.answersPerCard).toBe('multiple')
  })
})
