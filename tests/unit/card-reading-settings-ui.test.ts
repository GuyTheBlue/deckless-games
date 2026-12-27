// @vitest-environment nuxt
/**
 * Card-reading deck picker + editor UI (Nuxt UI components).
 *
 * Runs in the Nuxt test environment so the real UButton / UInput / USelect /
 * UModal / UCard / UBadge components resolve (they are auto-imported, aliased
 * to #build/ui/* — impossible to mount in plain happy-dom).
 *
 * Covers the deck flow (there is no game-type step: one game, decks are just
 * configurations): deck cards (name, description, tags, settings cog, PLAY) →
 * filter by TAG / search / sort → create new deck from scratch or copy a hard
 * default → edit → save/update (custom) or copy (hard default), plus the slot
 * editor that lives behind the cog.
 */
import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import USelect from '@nuxt/ui/components/Select.vue'
import CardReadingSettingsPanel from '../../app/components/card-reading/SettingsPanel.vue'
import CardReadingSetup from '../../app/components/card-reading/Setup.vue'
import { SLOT_PALETTE } from '../../layers/trivia/app/utils/card-reading'
import {
  defaultCardReadingDecks,
  defaultCardReadingSettings,
  normaliseCardReadingSettings
} from '../../layers/trivia/app/utils/card-reading-settings'
import type { CardReadingDeck } from '../../layers/trivia/app/utils/card-reading-settings'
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
  patch: Partial<ReturnType<typeof defaultCardReadingSettings>> = {},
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

/** Mount the deck panel with sane defaults for the picker. */
async function mountPanel(props: Record<string, unknown> = {}) {
  return mountSuspended(CardReadingSettingsPanel, {
    props: {
      settings: defaultCardReadingSettings(),
      available: bank.length,
      questions: bank,
      decks: defaultCardReadingDecks(),
      activeDeckId: null,
      ...props
    }
  })
}

/** Open a deck's editor the way a user does: press its settings cog. */
async function openEditor(wrapper: Awaited<ReturnType<typeof mountSuspended>>, deckId: string) {
  const card = wrapper.find(`[data-deck="${deckId}"]`)
  expect(card.exists()).toBe(true)
  const cog = card.findAll('button').find(b => (b.attributes('aria-label') ?? '').startsWith('Deck settings for'))
  expect(cog).toBeTruthy()
  await cog!.trigger('click')
}

/* UModal renders its content through a Teleport, so the dialogs live in
 * document.body rather than inside the mounted wrapper — reach them with DOM
 * queries and dispatch the same events a user would. */
function dialogEl<T extends HTMLElement>(selector: string): T {
  // A closed dialog can linger in body, so always take the most recent one.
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

function dialogButtonDisabled(selector: string): boolean {
  return dialogEl<HTMLButtonElement>(selector).disabled
}

describe('card-reading decks — deck picker (deck cards, no game-type step)', () => {
  it('lists the hard defaults as deck cards with name, description, tags, cog and PLAY', async () => {
    const wrapper = await mountPanel()

    const cards = wrapper.findAll('.gg-cset__deck-card')
    expect(cards).toHaveLength(4)
    expect(wrapper.text()).toContain('FRIENDS TRIVIA 6')
    expect(wrapper.text()).toContain('FRIENDS TRIVIA 10')
    expect(wrapper.text()).toContain('MIXED TRIVIA 6')
    expect(wrapper.text()).toContain('FRIENDS TRIVIA — MULTIPLE CHOICE')
    // Descriptions + data-set tags ride on the cards.
    expect(wrapper.text()).toContain('Six cards, six questions each — all Friends.')
    const friendsCard = wrapper.find('[data-deck="friends-6"]')
    expect(friendsCard.findAll('.gg-cset__deck-tag').map(node => node.text())).toEqual(['friends'])
    const mixedCard = wrapper.find('[data-deck="mixed-6"]')
    expect(mixedCard.findAll('.gg-cset__deck-tag').map(node => node.text())).toEqual(['mixed'])
    // Defaults are marked DEFAULT and cannot be deleted — only copied.
    expect(wrapper.findAll('.gg-cset__deck-card--default')).toHaveLength(4)
    expect(wrapper.text()).toContain('DEFAULT')
    expect(wrapper.find('[aria-label="Delete Friends Trivia 6"]').exists()).toBe(false)
    expect(wrapper.find('[aria-label="Copy Friends Trivia 6"]').exists()).toBe(true)
    // Every card has a settings cog and a PLAY button.
    expect(friendsCard.find('[aria-label="Deck settings for Friends Trivia 6"]').exists()).toBe(true)
    expect(friendsCard.find('[aria-label="Play Friends Trivia 6"]').exists()).toBe(true)
    // No deck is active yet → the hand-made set-up can be opened.
    expect(wrapper.find('[aria-label="Edit current set-up"]').exists()).toBe(true)
  })

  it('has no game-type step — the deck list opens straight away, narrowed by TAGS', async () => {
    const wrapper = await mountPanel()

    // No game-type picker at all.
    expect(wrapper.findAll('[data-gametype]')).toHaveLength(0)
    expect(wrapper.text()).not.toContain('GAME TYPE')
    expect(wrapper.text()).toContain('1 · DECKS')

    // Tag chips are the deck's own tags (never a game type).
    const chips = wrapper.findAll('[data-deck-tag-filter]')
    expect(chips.map(node => node.attributes('data-deck-tag-filter'))).toEqual(['all', 'friends', 'mixed'])
    expect(wrapper.findAll('.gg-cset__deck-card')).toHaveLength(4)

    // Friends narrows to the Friends decks.
    await wrapper.find('[data-deck-tag-filter="friends"]').trigger('click')
    expect(wrapper.findAll('.gg-cset__deck-card').map(node => node.attributes('data-deck')))
      .toEqual(['friends-6', 'friends-10', 'friends-trivia-mc'])
    // Mixed narrows to the mixed deck.
    await wrapper.find('[data-deck-tag-filter="mixed"]').trigger('click')
    expect(wrapper.findAll('.gg-cset__deck-card').map(node => node.attributes('data-deck'))).toEqual(['mixed-6'])
    // ALL restores every deck.
    await wrapper.find('[data-deck-tag-filter="all"]').trigger('click')
    expect(wrapper.findAll('.gg-cset__deck-card')).toHaveLength(4)
  })

  it('shows the multiple-choice deck as a deck card that PLAY hands to the trivia page', async () => {
    const wrapper = await mountPanel()

    const mc = wrapper.find('[data-deck="friends-trivia-mc"]')
    expect(mc.exists()).toBe(true)
    expect(mc.find('.gg-cset__deck-mode').text()).toBe('MULTIPLE CHOICE PAGE')
    await wrapper.find('[aria-label="Play Friends Trivia — Multiple Choice"]').trigger('click')
    expect(wrapper.emitted('play-deck')).toEqual([['friends-trivia-mc']])
  })

  it('filters the deck list by name, description and summary', async () => {
    const wrapper = await mountPanel({
      decks: [...defaultCardReadingDecks(), customDeck('custom-friday-night', 'Friday Night', { questionsPerCard: 4 }, 'season 1-3, hard questions')]
    })

    const search = wrapper.find('#gg-cset-deck-search')
    await search.setValue('friday')
    expect(wrapper.findAll('.gg-cset__deck-card')).toHaveLength(1)
    expect(wrapper.text()).toContain('FRIDAY NIGHT')

    // Description text is searchable too.
    await search.setValue('season 1-3, hard')
    expect(wrapper.findAll('.gg-cset__deck-card')).toHaveLength(1)
    expect(wrapper.text()).toContain('FRIDAY NIGHT')

    // Summary text is searchable too ("10 per card" only matches Friends 10).
    await search.setValue('10 per card')
    expect(wrapper.findAll('.gg-cset__deck-card')).toHaveLength(1)
    expect(wrapper.text()).toContain('FRIENDS TRIVIA 10')

    await search.setValue('nothing-like-this')
    expect(wrapper.findAll('.gg-cset__deck-card')).toHaveLength(0)
    expect(wrapper.find('[data-decks-empty]').exists()).toBe(true)
  })

  it('sorts the deck list by name, recently saved, and defaults first', async () => {
    const older = customDeck('custom-older', 'Zebra Night')
    const newer = { ...customDeck('custom-newer', 'Alpha Night'), updatedAt: 1_800_000_000_000 }
    const wrapper = await mountPanel({
      decks: [...defaultCardReadingDecks(), older, newer]
    })

    const sort = wrapper.findAllComponents(USelect)[0]
    expect(sort).toBeTruthy()

    await sort.vm.$emit('update:modelValue', 'name')
    let names = wrapper.findAll('.gg-cset__deck-name').map(node => node.text())
    expect(names).toEqual(['ALPHA NIGHT', 'FRIENDS TRIVIA — MULTIPLE CHOICE', 'FRIENDS TRIVIA 10', 'FRIENDS TRIVIA 6', 'MIXED TRIVIA 6', 'ZEBRA NIGHT'])

    await sort.vm.$emit('update:modelValue', 'recent')
    names = wrapper.findAll('.gg-cset__deck-name').map(node => node.text())
    // Newest custom deck first; hard defaults (no timestamp) drop to the bottom.
    expect(names[0]).toBe('ALPHA NIGHT')
    expect(names[1]).toBe('ZEBRA NIGHT')

    await sort.vm.$emit('update:modelValue', 'default-first')
    names = wrapper.findAll('.gg-cset__deck-name').map(node => node.text())
    expect(names.slice(0, 4)).toEqual(['FRIENDS TRIVIA 6', 'FRIENDS TRIVIA 10', 'MIXED TRIVIA 6', 'FRIENDS TRIVIA — MULTIPLE CHOICE'])
  })

  it('PLAY on a deck card emits play-deck with that deck id', async () => {
    const wrapper = await mountPanel()

    await wrapper.find('[aria-label="Play Friends Trivia 10"]').trigger('click')

    expect(wrapper.emitted('play-deck')).toEqual([['friends-10']])
  })

  it('the settings cog selects the deck and opens its settings', async () => {
    const wrapper = await mountPanel()

    await openEditor(wrapper, 'friends-10')

    expect(wrapper.emitted('apply-deck')).toEqual([['friends-10']])
    expect(wrapper.find('.gg-cset__editor-head').exists()).toBe(true)
    expect(wrapper.find('#gg-cset-per-card').exists()).toBe(true)
  })
})

describe('card-reading decks — hard defaults, copy flow, create new', () => {
  it('locks a hard default: no name/description fields, no SAVE, controls disabled, copy offered', async () => {
    const deck = defaultCardReadingDecks()[0]!
    const wrapper = await mountPanel({
      settings: deck.settings,
      activeDeckId: 'friends-6'
    })

    await openEditor(wrapper, 'friends-6')

    expect(wrapper.find('[data-locked]').exists()).toBe(true)
    expect(wrapper.text()).toContain('CANNOT BE ALTERED')
    // No rename/description fields and no SAVE/DELETE while a hard default is active.
    expect(wrapper.find('#gg-cset-deck-name').exists()).toBe(false)
    expect(wrapper.find('#gg-cset-deck-description').exists()).toBe(false)
    expect(wrapper.find('[aria-label="Save deck"]').exists()).toBe(false)
    expect(wrapper.find('[aria-label="Delete deck"]').exists()).toBe(false)
    // The editor controls are disabled.
    expect(wrapper.find('#gg-cset-per-card').attributes('disabled')).toBeDefined()
    expect(wrapper.find('[aria-label="Slot 1: BLUE"]').attributes('disabled')).toBeDefined()
    // Copy & edit is the way out.
    expect(wrapper.find('[aria-label="Copy deck and edit"]').exists()).toBe(true)
  })

  it('copies a hard default: name + description dialog prefilled, confirm emits copy-deck', async () => {
    const wrapper = await mountPanel()

    await wrapper.find('[aria-label="Copy Friends Trivia 6"]').trigger('click')

    expect(dialogEl<HTMLInputElement>('#gg-cset-name-input').value).toBe('Friends Trivia 6 COPY')
    expect(dialogEl<HTMLInputElement>('#gg-cset-desc-input').value).toBe('Six cards, six questions each — all Friends.')

    await typeInDialog('#gg-cset-desc-input', 'My own Friends deck')
    await clickDialog('.gg-cset__name-save')

    expect(wrapper.emitted('copy-deck')).toEqual([['friends-6', { name: 'Friends Trivia 6 COPY', description: 'My own Friends deck' }]])
  })

  it('starts a new deck from scratch through the name + description dialog', async () => {
    const wrapper = await mountPanel()

    await wrapper.find('[aria-label="New deck"]').trigger('click')
    expect(dialogEl<HTMLInputElement>('#gg-cset-name-input').value).toBe('')

    // Empty name → confirm disabled.
    expect(dialogButtonDisabled('.gg-cset__name-save')).toBe(true)

    await typeInDialog('#gg-cset-name-input', 'Sunday Night')
    await typeInDialog('#gg-cset-desc-input', 'season 1-3, hard questions')
    expect(dialogButtonDisabled('.gg-cset__name-save')).toBe(false)
    await clickDialog('.gg-cset__name-save')

    expect(wrapper.emitted('new-deck')).toEqual([[{ name: 'Sunday Night', description: 'season 1-3, hard questions' }]])
    // Creating a deck drops straight into the editor so it can be configured.
    expect(wrapper.find('.gg-cset__editor-head').exists()).toBe(true)
  })

  it('refuses a new deck named after a hard default', async () => {
    const wrapper = await mountPanel()

    await wrapper.find('[aria-label="New deck"]').trigger('click')
    await typeInDialog('#gg-cset-name-input', 'Friends Trivia 6')

    expect(document.querySelector('[data-name-clash]')).toBeTruthy()
    expect(dialogButtonDisabled('.gg-cset__name-save')).toBe(true)
    await clickDialog('.gg-cset__name-save')
    expect(wrapper.emitted('new-deck')).toBeUndefined()
  })

  it('warns when the typed name replaces an existing custom deck', async () => {
    const wrapper = await mountPanel({
      decks: [...defaultCardReadingDecks(), customDeck('custom-friday-night', 'Friday Night')]
    })

    await wrapper.find('[aria-label="New deck"]').trigger('click')
    await typeInDialog('#gg-cset-name-input', 'Friday Night')

    expect(document.querySelector('[data-name-replace]')).toBeTruthy()
  })
})

describe('card-reading decks — custom deck: edit, save, save as new, delete', () => {
  const custom = customDeck('custom-friday-night', 'Friday Night', {}, 'season 1-3, hard questions')

  it('shows a custom deck with its name + description, SAVE gated on changes, confirm before overwrite', async () => {
    const wrapper = await mountPanel({
      settings: custom.settings,
      decks: [...defaultCardReadingDecks(), custom],
      activeDeckId: 'custom-friday-night'
    })

    await openEditor(wrapper, 'custom-friday-night')

    const name = wrapper.find('#gg-cset-deck-name')
    expect((name.element as HTMLInputElement).value).toBe('Friday Night')
    const desc = wrapper.find('#gg-cset-deck-description')
    expect((desc.element as HTMLInputElement).value).toBe('season 1-3, hard questions')
    // Nothing changed yet → SAVE is disabled.
    expect((wrapper.find('[aria-label="Save deck"]').element as HTMLButtonElement).disabled).toBe(true)

    // Hand-edit a control → SAVE arms up. The page echoes the change back as a prop.
    await wrapper.find('#gg-cset-per-card').setValue('8')
    await wrapper.setProps({ settings: normaliseCardReadingSettings({ ...custom.settings, questionsPerCard: 8 }) })
    const save = wrapper.find('[aria-label="Save deck"]')
    expect((save.element as HTMLButtonElement).disabled).toBe(false)

    // SAVE asks first (confirm dialog), then emits update-deck.
    await save.trigger('click')
    expect(wrapper.emitted('update-deck')).toBeUndefined()
    await clickDialog('.gg-cset__confirm-yes')
    expect(wrapper.emitted('update-deck')).toEqual([['custom-friday-night', { name: 'Friday Night', description: 'season 1-3, hard questions' }]])
  })

  it('renames a custom deck and updates its description in the same save', async () => {
    const wrapper = await mountPanel({
      settings: custom.settings,
      decks: [...defaultCardReadingDecks(), custom],
      activeDeckId: 'custom-friday-night'
    })

    await openEditor(wrapper, 'custom-friday-night')
    await wrapper.find('#gg-cset-deck-name').setValue('Saturday Night')
    await wrapper.find('#gg-cset-deck-description').setValue('weekend warm-up')
    await wrapper.find('[aria-label="Save deck"]').trigger('click')
    await clickDialog('.gg-cset__confirm-yes')

    expect(wrapper.emitted('update-deck')).toEqual([['custom-friday-night', { name: 'Saturday Night', description: 'weekend warm-up' }]])
  })

  it('saves a copy under a new name without touching the original', async () => {
    const wrapper = await mountPanel({
      settings: custom.settings,
      decks: [...defaultCardReadingDecks(), custom],
      activeDeckId: 'custom-friday-night'
    })

    await openEditor(wrapper, 'custom-friday-night')
    await wrapper.find('[aria-label="Save as new deck"]').trigger('click')

    expect(dialogEl<HTMLInputElement>('#gg-cset-name-input').value).toBe('Friday Night COPY')
    await clickDialog('.gg-cset__name-save')

    expect(wrapper.emitted('save-deck')).toEqual([[{ name: 'Friday Night COPY', description: 'season 1-3, hard questions' }]])
    expect(wrapper.emitted('update-deck')).toBeUndefined()
  })

  it('deletes a custom deck only after the confirm dialog', async () => {
    const wrapper = await mountPanel({
      settings: custom.settings,
      decks: [...defaultCardReadingDecks(), custom],
      activeDeckId: 'custom-friday-night'
    })

    await openEditor(wrapper, 'custom-friday-night')
    await wrapper.find('[aria-label="Delete deck"]').trigger('click')
    expect(wrapper.emitted('delete-deck')).toBeUndefined()

    await clickDialog('.gg-cset__confirm-yes')
    expect(wrapper.emitted('delete-deck')).toEqual([['custom-friday-night']])
  })

  it('cancelling the confirm dialog leaves the deck alone', async () => {
    const wrapper = await mountPanel({
      settings: custom.settings,
      decks: [...defaultCardReadingDecks(), custom],
      activeDeckId: 'custom-friday-night'
    })

    await openEditor(wrapper, 'custom-friday-night')
    await wrapper.find('[aria-label="Delete deck"]').trigger('click')
    await clickDialog('.gg-cset__confirm-cancel')

    expect(wrapper.emitted('delete-deck')).toBeUndefined()
  })
})

describe('card-reading decks — slot editor (colours, titles, tags, reorder, forecast)', () => {
  const custom = customDeck('custom-mine', 'Mine')

  async function mountEditor(settingsPatch: Record<string, unknown> = {}, props: Record<string, unknown> = {}) {
    const merged = {
      settings: normaliseCardReadingSettings(settingsPatch),
      decks: [...defaultCardReadingDecks(), custom],
      activeDeckId: 'custom-mine' as string | null,
      ...props
    }
    const wrapper = await mountPanel(merged)
    if (merged.activeDeckId === null) {
      // Hand-made set-up: the editor opens from the "edit current set-up" button.
      await wrapper.find('[aria-label="Edit current set-up"]').trigger('click')
    }
    else {
      await openEditor(wrapper, merged.activeDeckId)
    }
    return wrapper
  }

  it('shows one colour row per question slot with the whole palette', async () => {
    const wrapper = await mountEditor({ questionsPerCard: 3, turns: 2 }, { activeDeckId: null, decks: defaultCardReadingDecks() })

    expect(wrapper.findAll('.gg-cset__slot')).toHaveLength(3)
    expect(wrapper.findAll('.gg-cset__slot')[0]?.findAll('.gg-cset__swatch')).toHaveLength(SLOT_PALETTE.length)
    expect(wrapper.find('[aria-label="Slot 1: RED"]').attributes('aria-pressed')).toBe('true')
    expect(wrapper.find('[aria-label="Slot 1: BLUE"]').attributes('aria-pressed')).toBe('false')
    // The pressed swatch is the one that carries the highlight class.
    expect(wrapper.find('[aria-label="Slot 1: RED"]').classes()).toContain('gg-swatch--on')
    expect(wrapper.find('[aria-label="Slot 1: BLUE"]').classes()).not.toContain('gg-swatch--on')
  })

  it('emits a colour change for one slot without touching the others', async () => {
    const wrapper = await mountEditor({
      questionsPerCard: 2,
      colours: ['#F44336', '#2196F3']
    })

    await wrapper.find('[aria-label="Slot 2: GREEN"]').trigger('click')

    const patch = wrapper.emitted('change')?.[0]?.[0] as { colours: string[] }
    expect(patch.colours[0]).toBe('#F44336')
    expect(patch.colours[1]).toBe('#4CAF50')
  })

  it('accepts a custom colour from the native colour input', async () => {
    const wrapper = await mountEditor({ questionsPerCard: 1 })

    const input = wrapper.find('[aria-label="Custom colour for slot 1"]')
    expect(input.attributes('type')).toBe('color')
    await input.setValue('#123456')

    const patch = wrapper.emitted('change')?.at(-1)?.[0] as { colours: string[] }
    expect(patch.colours[0]).toBe('#123456')
  })

  it('emits number changes for questions per card and turns', async () => {
    const wrapper = await mountEditor()

    await wrapper.find('#gg-cset-per-card').setValue('9')
    await wrapper.find('#gg-cset-turns').setValue('4')

    const patches = wrapper.emitted('change')?.map(call => call[0]) as { questionsPerCard?: number, turns?: number }[]
    expect(patches[0]).toEqual({ questionsPerCard: 9 })
    expect(patches[1]).toEqual({ turns: 4 })
  })

  it('shows the pack forecast and the reset button', async () => {
    const wrapper = await mountEditor({ questionsPerCard: 5, turns: 3 }, { questions: [], available: 727 })

    expect(wrapper.find('[data-forecast="usage"]').text()).toBe('USING 5 × 3 = 15 QUESTIONS OUT OF 727 AVAILABLE')
    expect(wrapper.text()).not.toContain('DECK WILL BE SHORT')

    await wrapper.find('[aria-label="Reset to defaults"]').trigger('click')
    expect(wrapper.emitted('reset')).toHaveLength(1)
  })

  it('warns when the deck asked for is bigger than the bank', async () => {
    const wrapper = await mountEditor({ questionsPerCard: 6, turns: 6 }, { questions: [], available: 10, decks: [...defaultCardReadingDecks(), custom] })

    expect(wrapper.text()).toContain('DECK WILL BE SHORT')
    expect(wrapper.find('[data-forecast="pack"]').text()).toBe('10 ÷ 6 = 1 POTENTIAL CARDS (MAX 1 TURNS)')
  })

  it('caps the turns input at floor(available ÷ per card) — no fixed 50-turn cap', async () => {
    const wrapper = await mountEditor({ questionsPerCard: 6, turns: 6 }, { questions: [], available: 727 })

    expect(wrapper.find('#gg-cset-turns').attributes('max')).toBe('121')
    expect(wrapper.find('[data-max-turns]').text()).toContain('MAX 121 TURNS')

    await wrapper.setProps({ settings: normaliseCardReadingSettings({ questionsPerCard: 2, turns: 6 }) })
    expect(wrapper.find('#gg-cset-turns').attributes('max')).toBe('363')
    expect(wrapper.find('[data-max-turns]').text()).toContain('MAX 363 TURNS')
  })

  it('assigns tags to a slot (multi-select, AND logic) and clears them again', async () => {
    const wrapper = await mountEditor({ questionsPerCard: 2 }, { activeDeckId: null, decks: defaultCardReadingDecks() })

    // The tag picker opens on tap (no raw summary/details element).
    await wrapper.find('[aria-label="Slot 1 tag filter"]').trigger('click')
    expect(wrapper.text()).toContain('SERIES')
    expect(wrapper.find('[aria-label="Slot 1 tag friends"]').exists()).toBe(true)
    expect(wrapper.find('[aria-label="Slot 1 tag hard"]').exists()).toBe(true)
    expect(wrapper.find('[aria-label="Slot 1 tag bbt"]').exists()).toBe(true)

    await wrapper.find('[aria-label="Slot 1 tag friends"]').trigger('click')
    let patch = wrapper.emitted('change')?.at(-1)?.[0] as { slotTags: string[][] }
    expect(patch.slotTags[0]).toEqual(['friends'])

    // Slot 2 has its own filter — toggling it does not touch slot 1.
    await wrapper.find('[aria-label="Slot 2 tag filter"]').trigger('click')
    await wrapper.find('[aria-label="Slot 2 tag bbt"]').trigger('click')
    patch = wrapper.emitted('change')?.at(-1)?.[0] as { slotTags: string[][] }
    expect(patch.slotTags[0]).toEqual([])
    expect(patch.slotTags[1]).toEqual(['bbt'])
  })

  it('shows the slot tag filter on the toggle and removes a tag when tapped again', async () => {
    const wrapper = await mountEditor({ questionsPerCard: 1, slotTags: [['friends', 'season 1']] })

    expect(wrapper.find('[aria-label="Slot 1 tag filter"]').text()).toBe('TAGS: FRIENDS + SEASON 1')

    await wrapper.find('[aria-label="Slot 1 tag filter"]').trigger('click')
    expect(wrapper.find('[aria-label="Slot 1 tag friends"]').attributes('aria-pressed')).toBe('true')

    await wrapper.find('[aria-label="Slot 1 tag friends"]').trigger('click')
    const patch = wrapper.emitted('change')?.at(-1)?.[0] as { slotTags: string[][] }
    expect(patch.slotTags[0]).toEqual(['season 1'])
  })

  it('counts each slot off the bank and forecasts with the combined filters', async () => {
    const wrapper = await mountEditor({
      questionsPerCard: 2,
      turns: 1,
      slotTags: [['friends'], ['bbt']]
    })

    const counts = wrapper.findAll('.gg-cset__slot-count').map(node => node.text())
    expect(counts).toEqual(['3 MATCHES', '3 MATCHES'])
    expect(wrapper.find('[data-forecast="usage"]').text()).toBe('USING 2 × 1 = 2 QUESTIONS OUT OF 6 AVAILABLE')
    expect(wrapper.find('[data-forecast="pack"]').text()).toBe('6 ÷ 2 = 3 POTENTIAL CARDS (MAX 3 TURNS)')
  })

  it('reorders slots by drag-and-drop (dragstart → drop)', async () => {
    const wrapper = await mountEditor({ questionsPerCard: 3 })

    const slots = wrapper.findAll('.gg-cset__slot')
    expect(slots).toHaveLength(3)

    await slots[0]?.trigger('dragstart')
    await slots[2]?.trigger('drop')

    expect(wrapper.emitted('reorder')).toEqual([[0, 2]])
  })

  it('reorders slots with the move buttons (touch/keyboard fallback) and clamps the ends', async () => {
    const wrapper = await mountEditor({ questionsPerCard: 3 })

    await wrapper.find('[aria-label="Move slot 1 later"]').trigger('click')
    await wrapper.find('[aria-label="Move slot 3 earlier"]').trigger('click')
    expect(wrapper.emitted('reorder')).toEqual([[0, 1], [2, 1]])

    expect(wrapper.find('[aria-label="Move slot 1 earlier"]').attributes('disabled')).toBeDefined()
    expect(wrapper.find('[aria-label="Move slot 3 later"]').attributes('disabled')).toBeDefined()
  })

  it('keeps a typed space in a slot title while the field has focus, then shows the trimmed title on blur', async () => {
    const wrapper = await mountEditor({ questionsPerCard: 2 }, { activeDeckId: null, decks: defaultCardReadingDecks() })

    const input = wrapper.find('[aria-label="Slot 1 title"]')
    expect((input.element as HTMLInputElement).value).toBe('')

    await input.setValue('Season ')
    expect((input.element as HTMLInputElement).value).toBe('Season ')
    await input.setValue('Season 1-2')
    expect((input.element as HTMLInputElement).value).toBe('Season 1-2')

    const patch = wrapper.emitted('change')?.at(-1)?.[0] as { slotTitles: string[] }
    expect(patch.slotTitles.slice(0, 2)).toEqual(['Season 1-2', ''])

    await input.trigger('blur')
    expect((input.element as HTMLInputElement).value).toBe('Season 1-2')
  })
})

describe('card-reading — deck picker inside the setup screen', () => {
  const counts = { all: 727, easy: 182, medium: 240, hard: 305 }

  it('shows the deck picker inline on the setup screen — straight to the deck cards, no game-type step', async () => {
    const wrapper = await mountSuspended(CardReadingSetup, {
      props: { counts, settings: defaultCardReadingSettings(), decks: defaultCardReadingDecks() }
    })

    expect(wrapper.find('.gg-cset').exists()).toBe(true)
    expect(wrapper.text()).toContain('DECKS')
    expect(wrapper.text()).toContain('FRIENDS TRIVIA 6')
    expect(wrapper.findAll('[data-gametype]')).toHaveLength(0)
    expect(wrapper.text()).not.toContain('GAME TYPE')
    // Tag chips, not game types, narrow the list.
    expect(wrapper.findAll('[data-deck-tag-filter]').length).toBeGreaterThan(0)
    expect(wrapper.find('[data-active-deck]').text()).toContain('CUSTOM SET-UP')
  })

  it('PLAY on the multiple-choice deck emits play-route to the Friends trivia page instead of dealing', async () => {
    const wrapper = await mountSuspended(CardReadingSetup, {
      props: { counts, decks: defaultCardReadingDecks() }
    })

    await wrapper.find('[aria-label="Play Friends Trivia — Multiple Choice"]').trigger('click')

    expect(wrapper.emitted('deck-applied')).toEqual([['friends-trivia-mc']])
    expect(wrapper.emitted('play-route')).toEqual([['/game/friends-trivia']])
    expect(wrapper.emitted('start')).toBeUndefined()
  })

  it('PLAY on a deck emits deck-applied + update:settings + start with that deck settings', async () => {
    const wrapper = await mountSuspended(CardReadingSetup, {
      props: {
        counts: { all: 727, easy: 182, medium: 240, hard: 305 },
        decks: defaultCardReadingDecks()
      }
    })

    await wrapper.find('[aria-label="Play Friends Trivia 10"]').trigger('click')

    expect(wrapper.emitted('deck-applied')).toEqual([['friends-10']])
    const emitted = wrapper.emitted('update:settings')?.at(-1)?.[0] as { questionsPerCard: number, slotTags: string[][] }
    expect(emitted.questionsPerCard).toBe(10)
    expect(emitted.slotTags.slice(0, 10)).toEqual(Array.from({ length: 10 }, () => ['friends']))
    const payload = wrapper.emitted('start')?.[0]?.[0] as { questionsPerCard: number, turns: number, slotTags: string[][] }
    expect(payload.questionsPerCard).toBe(10)
    expect(payload.turns).toBe(10)
    expect(payload.slotTags.slice(0, 10)).toEqual(Array.from({ length: 10 }, () => ['friends']))
  })

  it('the settings cog opens a hard default read-only and emits deck-applied', async () => {
    const wrapper = await mountSuspended(CardReadingSetup, {
      props: {
        counts: { all: 6, easy: 2, medium: 2, hard: 2 },
        questions: bank,
        decks: defaultCardReadingDecks()
      }
    })

    await openEditor(wrapper, 'friends-10')

    expect(wrapper.emitted('deck-applied')).toEqual([['friends-10']])
    const emitted = wrapper.emitted('update:settings')?.at(-1)?.[0] as { questionsPerCard: number, slotTags: string[][] }
    expect(emitted.questionsPerCard).toBe(10)
    expect(emitted.slotTags.slice(0, 10)).toEqual(Array.from({ length: 10 }, () => ['friends']))
    expect(wrapper.findAll('.gg-cset__slot')).toHaveLength(10)
  })

  it('NEW DECK resets to the defaults and emits new-deck', async () => {
    const wrapper = await mountSuspended(CardReadingSetup, {
      props: {
        counts,
        settings: normaliseCardReadingSettings({ questionsPerCard: 3, turns: 2, difficulty: 'hard' }),
        decks: defaultCardReadingDecks()
      }
    })

    await wrapper.find('[aria-label="New deck"]').trigger('click')
    await typeInDialog('#gg-cset-name-input', 'Sunday Night')
    await clickDialog('.gg-cset__name-save')

    expect(wrapper.emitted('new-deck')).toEqual([[{ name: 'Sunday Night', description: '' }]])
    expect(wrapper.emitted('reset-settings')).toHaveLength(1)
    const emitted = wrapper.emitted('update:settings')?.at(-1)?.[0] as { questionsPerCard: number, turns: number, difficulty: string }
    expect(emitted.questionsPerCard).toBe(6)
    expect(emitted.turns).toBe(6)
    expect(emitted.difficulty).toBe('all')
  })

  it('COPY on a hard default applies it and emits copy-deck', async () => {
    const wrapper = await mountSuspended(CardReadingSetup, {
      props: {
        counts: { all: 6, easy: 2, medium: 2, hard: 2 },
        questions: bank,
        decks: defaultCardReadingDecks()
      }
    })

    await wrapper.find('[aria-label="Copy Friends Trivia 10"]').trigger('click')
    await typeInDialog('#gg-cset-name-input', 'My Friends Ten')
    await clickDialog('.gg-cset__name-save')

    expect(wrapper.emitted('deck-applied')).toEqual([['friends-10']])
    expect(wrapper.emitted('copy-deck')).toEqual([['friends-10', { name: 'My Friends Ten', description: 'Ten cards, ten questions each — the long Friends night.' }]])
    const emitted = wrapper.emitted('update:settings')?.at(-1)?.[0] as { questionsPerCard: number }
    expect(emitted.questionsPerCard).toBe(10)
  })

  it('emits save-deck, update-deck and delete-deck from the panel', async () => {
    const mine = customDeck('custom-mine', 'Mine', {}, 'my deck')
    const wrapper = await mountSuspended(CardReadingSetup, {
      props: {
        counts: { all: 6, easy: 2, medium: 2, hard: 2 },
        questions: bank,
        settings: mine.settings,
        decks: [...defaultCardReadingDecks(), mine],
        activeDeckId: 'custom-mine'
      }
    })

    await openEditor(wrapper, 'custom-mine')

    // Save as new.
    await wrapper.find('[aria-label="Save as new deck"]').trigger('click')
    await typeInDialog('#gg-cset-name-input', 'Mine Copy')
    await clickDialog('.gg-cset__name-save')
    expect(wrapper.emitted('save-deck')).toEqual([[{ name: 'Mine Copy', description: 'my deck' }]])

    // Save over in place.
    await wrapper.find('#gg-cset-turns').setValue('2')
    await wrapper.find('[aria-label="Save deck"]').trigger('click')
    await clickDialog('.gg-cset__confirm-yes')
    expect(wrapper.emitted('update-deck')).toEqual([['custom-mine', { name: 'Mine', description: 'my deck' }]])

    // Delete.
    await wrapper.find('[aria-label="Delete deck"]').trigger('click')
    await clickDialog('.gg-cset__confirm-yes')
    expect(wrapper.emitted('delete-deck')).toEqual([['custom-mine']])
  })

  it('numbers edits in the deck editor re-forecast the pack', async () => {
    const wrapper = await mountSuspended(CardReadingSetup, {
      props: { counts, settings: defaultCardReadingSettings(), decks: defaultCardReadingDecks(), activeDeckId: 'friends-6' }
    })
    await openEditor(wrapper, 'friends-6')

    expect(wrapper.find('[data-forecast="usage"]').text()).toBe('USING 6 × 6 = 36 QUESTIONS OUT OF 727 AVAILABLE')
    expect(wrapper.find('[data-forecast="pack"]').text()).toBe('727 ÷ 6 = 121 POTENTIAL CARDS (MAX 121 TURNS)')
  })

  it('clamps turns down to what the pack can build', async () => {
    const wrapper = await mountSuspended(CardReadingSetup, {
      props: {
        counts: { all: 10, easy: 2, medium: 4, hard: 4 },
        settings: defaultCardReadingSettings(),
        decks: defaultCardReadingDecks(),
        activeDeckId: null
      }
    })
    await wrapper.find('[aria-label="Edit current set-up"]').trigger('click')

    await wrapper.find('#gg-cset-turns').setValue('20')

    const emitted = wrapper.emitted('update:settings')?.at(-1)?.[0] as { turns: number }
    expect(emitted.turns).toBe(1)
  })

  it('resets every setting back to the defaults', async () => {
    const wrapper = await mountSuspended(CardReadingSetup, {
      props: {
        counts,
        settings: normaliseCardReadingSettings({ questionsPerCard: 3, turns: 2, difficulty: 'hard' }),
        decks: defaultCardReadingDecks()
      }
    })

    expect(wrapper.find('[data-active-deck]').text()).toContain('2 CARDS · 6 QUESTIONS')
    await wrapper.find('[aria-label="Edit current set-up"]').trigger('click')
    await wrapper.find('[aria-label="Reset to defaults"]').trigger('click')

    expect(wrapper.emitted('reset-settings')).toHaveLength(1)
    const emitted = wrapper.emitted('update:settings')?.at(-1)?.[0] as { questionsPerCard: number, turns: number, difficulty: string }
    expect(emitted.questionsPerCard).toBe(6)
    expect(emitted.turns).toBe(6)
    expect(emitted.difficulty).toBe('all')
    expect(wrapper.find('[data-active-deck]').text()).toContain('6 CARDS · 36 QUESTIONS')
  })

  it('keeps a custom deck selected while it is edited, so SAVE writes back over it', async () => {
    const mine = customDeck('custom-mine', 'Mine')
    const wrapper = await mountSuspended(CardReadingSetup, {
      props: {
        counts: { all: 6, easy: 2, medium: 2, hard: 2 },
        questions: bank,
        settings: mine.settings,
        decks: [...defaultCardReadingDecks(), mine],
        activeDeckId: 'custom-mine'
      }
    })
    await openEditor(wrapper, 'custom-mine')

    await wrapper.find('#gg-cset-turns').setValue('2')

    // Still on the custom deck — the editor keeps its SAVE button.
    const applied = wrapper.emitted('deck-applied') ?? []
    expect(applied.length).toBeGreaterThan(0)
    expect(applied.at(-1)).toEqual(['custom-mine'])
    expect(wrapper.find('[aria-label="Save deck"]').exists()).toBe(true)
  })

  it('detaches from a hard default when the table settings change outside the editor', async () => {
    const wrapper = await mountSuspended(CardReadingSetup, {
      props: {
        counts: { all: 6, easy: 2, medium: 2, hard: 2 },
        questions: bank,
        settings: defaultCardReadingDecks()[0]!.settings,
        decks: defaultCardReadingDecks(),
        activeDeckId: 'friends-6'
      }
    })

    // A hard default can never be altered → changing the table detaches from it.
    await wrapper.find('[aria-label="Number of players"] button').trigger('click')
    expect(wrapper.emitted('deck-applied')?.at(-1)).toEqual([null])
  })

  it('moves a slot with its colour and tag filter when reordered, and stays off any deck', async () => {
    const settings = normaliseCardReadingSettings({
      questionsPerCard: 2,
      colours: ['#111111', '#222222'],
      slotTags: [['friends'], ['bbt']]
    })
    const wrapper = await mountSuspended(CardReadingSetup, {
      props: { counts: { all: 6, easy: 2, medium: 2, hard: 2 }, settings, questions: bank, decks: defaultCardReadingDecks() }
    })
    await wrapper.find('[aria-label="Edit current set-up"]').trigger('click')

    await wrapper.find('[aria-label="Move slot 1 later"]').trigger('click')

    const emitted = wrapper.emitted('update:settings')?.at(-1)?.[0] as { colours: string[], slotTags: string[][] }
    expect(emitted.colours.slice(0, 2)).toEqual(['#222222', '#111111'])
    expect(emitted.slotTags.slice(0, 2)).toEqual([['bbt'], ['friends']])
    expect(wrapper.emitted('deck-applied')?.at(-1)).toEqual([null])
  })
})

describe('players on the deck card — the players overlay', () => {
  /** Press the player chip on the named deck card (by its aria-label prefix). */
  async function pressPlayerChip(wrapper: Awaited<ReturnType<typeof mountSuspended>>, deckId: string) {
    const card = wrapper.find(`[data-deck="${deckId}"]`)
    expect(card.exists()).toBe(true)
    const chip = card.findAll('button').find(b => (b.attributes('aria-label') ?? '').startsWith('Players for'))
    expect(chip).toBeTruthy()
    await chip!.trigger('click')
    await nextTick()
  }

  /** The newest open players dialog's body. */
  function playerDialogBody(): HTMLElement {
    return dialogEl<HTMLElement>('.gg-pdlg__body')
  }

  it('shows a seat count chip on every deck card, separate from the settings cog', async () => {
    const wrapper = await mountPanel()

    const friendsCard = wrapper.find('[data-deck="friends-6"]')
    const chip = friendsCard.find('[aria-label="Players for Friends Trivia 6"]')
    expect(chip.exists()).toBe(true)
    expect(chip.text()).toContain('1 PLAYER')
    // The cog is still its own button — deck settings, not players.
    const cog = friendsCard.find('[aria-label="Deck settings for Friends Trivia 6"]')
    expect(cog.exists()).toBe(true)
    expect(cog.classes()).toContain('gg-cset__cog')
    expect(chip.classes()).toContain('gg-cset__players')
  })

  it('reads the seat count off the deck: a group deck card shows 4 PLAYERS', async () => {
    const four = customDeck('custom-four', 'Four Up', { playerMode: 'group', playerCount: 4 })
    const wrapper = await mountPanel({ decks: [...defaultCardReadingDecks(), four] })

    expect(wrapper.find('[aria-label="Players for Four Up"]').text()).toContain('4 PLAYERS')
    expect(wrapper.find('[aria-label="Players for Friends Trivia 6"]').text()).toContain('1 PLAYER')
  })

  it('opens the overlay from the chip: count stepper, names, palette + custom colour, SAVE emits', async () => {
    const wrapper = await mountPanel()
    await pressPlayerChip(wrapper, 'friends-6')

    // Peeking at a deck's players selects that deck on the table.
    expect(wrapper.emitted('apply-deck')?.at(-1)).toEqual(['friends-6'])
    expect((dialogEl('[data-player-count]').textContent ?? '')).toContain('1 PLAYER')
    // One seat is the floor: minus is disabled until a second player is added.
    expect(dialogButtonDisabled('[aria-label="Fewer players"]')).toBe(true)
    expect(dialogEl('[aria-label="Player 1 name"]')).toBeTruthy()

    // Ask for a second seat: the count and the row appear.
    await clickDialog('[aria-label="More players"]')
    expect((dialogEl('[data-player-count]').textContent ?? '')).toContain('2 PLAYERS')
    expect(playerDialogBody().querySelectorAll('.gg-pdlg__player')).toHaveLength(2)

    await typeInDialog('#gg-pdlg-name-1', '  Alice ')
    await typeInDialog('#gg-pdlg-name-2', 'Bob')

    // 8-swatch palette plus a native colour input, per seat.
    expect(playerDialogBody().querySelectorAll('[aria-label^="Player 1:"]')).toHaveLength(SLOT_PALETTE.length)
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
    // A hard default deck can never be altered — only the table changes.
    expect(wrapper.emitted('update-deck')).toBeUndefined()
  })

  it('seeds the overlay from the deck\'s saved players', async () => {
    const four = customDeck('custom-four', 'Four Up', {
      playerMode: 'group',
      playerCount: 4,
      playerNames: ['Alice', 'Bob', 'Cara', 'Dan'],
      playerColours: ['#111111', '#222222', '#333333', '#444444']
    })
    const wrapper = await mountPanel({ decks: [...defaultCardReadingDecks(), four] })
    await pressPlayerChip(wrapper, 'custom-four')

    expect((dialogEl('[data-player-count]').textContent ?? '')).toContain('4 PLAYERS')
    expect(dialogEl<HTMLInputElement>('#gg-pdlg-name-1').value).toBe('Alice')
    expect(dialogEl<HTMLInputElement>('#gg-pdlg-name-4').value).toBe('Dan')
  })

  it('steps the count down again and stops at one seat', async () => {
    const wrapper = await mountPanel()
    await pressPlayerChip(wrapper, 'friends-6')

    await clickDialog('[aria-label="More players"]')
    await clickDialog('[aria-label="More players"]')
    expect((dialogEl('[data-player-count]').textContent ?? '')).toContain('3 PLAYERS')

    await clickDialog('[aria-label="Fewer players"]')
    expect((dialogEl('[data-player-count]').textContent ?? '')).toContain('2 PLAYERS')
    await clickDialog('[aria-label="Fewer players"]')
    expect((dialogEl('[data-player-count]').textContent ?? '')).toContain('1 PLAYER')
    expect(dialogButtonDisabled('[aria-label="Fewer players"]')).toBe(true)
  })

  it('CANCEL throws the draft away — nothing is emitted', async () => {
    const wrapper = await mountPanel()
    await pressPlayerChip(wrapper, 'friends-6')

    await clickDialog('[aria-label="More players"]')
    await typeInDialog('#gg-pdlg-name-1', 'Ghost')
    await clickDialog('[aria-label="Cancel player settings"]')

    expect(wrapper.emitted('change')).toBeUndefined()
    expect(wrapper.emitted('update-deck')).toBeUndefined()
  })

  it('SAVE on a custom deck writes the players back into the deck in place', async () => {
    const mine = customDeck('custom-mine', 'Mine')
    const wrapper = await mountPanel({
      settings: mine.settings,
      decks: [...defaultCardReadingDecks(), mine],
      activeDeckId: 'custom-mine'
    })
    await pressPlayerChip(wrapper, 'custom-mine')

    await clickDialog('[aria-label="More players"]')
    await typeInDialog('#gg-pdlg-name-1', 'Alice')
    await clickDialog('[aria-label="Save players"]')
    await nextTick()

    const changed = wrapper.emitted('change')?.at(-1)?.[0] as { playerCount: number, playerMode: string }
    expect(changed.playerCount).toBe(2)
    expect(changed.playerMode).toBe('group')
    // The deck keeps them: SAVE writes the settings back into this deck.
    expect(wrapper.emitted('update-deck')?.at(-1)).toEqual(['custom-mine', { name: 'Mine', description: '' }])
    // Already the active deck — no need to re-apply it.
    expect(wrapper.emitted('apply-deck')).toBeUndefined()
  })
})

describe('players — the setup panel shows the saved seats', () => {
  const counts = { all: 727, easy: 182, medium: 240, hard: 305 }

  it('shows one seat per saved player with its colour and deals the saved names', async () => {
    const settings = normaliseCardReadingSettings({
      playerMode: 'group',
      playerCount: 2,
      playerNames: ['Alice', 'Bob'],
      playerColours: ['#111111', '#222222']
    })
    const wrapper = await mountSuspended(CardReadingSetup, {
      props: { counts, settings, decks: defaultCardReadingDecks() }
    })

    const inputs = wrapper.findAll('.gg-setup__input')
    expect(inputs).toHaveLength(2)
    expect((inputs[0]?.element as HTMLInputElement).value).toBe('Alice')
    expect((inputs[1]?.element as HTMLInputElement).value).toBe('Bob')

    const dots = wrapper.findAll('.gg-setup__seat-dot')
    expect(dots[0]?.attributes('style')).toContain('#111111')
    expect(dots[1]?.attributes('style')).toContain('#222222')

    await wrapper.find('form').trigger('submit')
    const payload = wrapper.emitted('start')?.[0]?.[0] as { players: { name: string }[] }
    expect(payload.players).toEqual([{ name: 'Alice' }, { name: 'Bob' }])
  })

  it('persists a typed seat name into the settings (playerNames)', async () => {
    const wrapper = await mountSuspended(CardReadingSetup, {
      props: { counts, settings: defaultCardReadingSettings(), decks: defaultCardReadingDecks() }
    })

    const group = wrapper.findAll('button').find(node => node.text().includes('2+ PLAYERS'))
    await group!.trigger('click')
    await wrapper.findAll('.gg-setup__input')[0]!.setValue('  Alice ')

    const emitted = wrapper.emitted('update:settings')?.at(-1)?.[0] as {
      playerMode: string
      playerCount: number
      playerNames: string[]
    }
    expect(emitted.playerMode).toBe('group')
    expect(emitted.playerCount).toBe(2)
    expect(emitted.playerNames.slice(0, 2)).toEqual(['Alice', ''])
  })

  it('drops a removed seat\'s name and colour and keeps the rest in order', async () => {
    const settings = normaliseCardReadingSettings({
      playerMode: 'group',
      playerCount: 3,
      playerNames: ['Alice', 'Bob', 'Cara'],
      playerColours: ['#111111', '#222222', '#333333']
    })
    const wrapper = await mountSuspended(CardReadingSetup, {
      props: { counts, settings, decks: defaultCardReadingDecks() }
    })

    await wrapper.find('[aria-label="Remove player 2"]').trigger('click')

    const emitted = wrapper.emitted('update:settings')?.at(-1)?.[0] as {
      playerCount: number
      playerNames: string[]
      playerColours: string[]
    }
    expect(emitted.playerCount).toBe(2)
    expect(emitted.playerNames.slice(0, 2)).toEqual(['Alice', 'Cara'])
    expect(emitted.playerColours.slice(0, 2)).toEqual(['#111111', '#333333'])
  })
})
