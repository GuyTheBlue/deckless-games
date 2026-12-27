// @vitest-environment nuxt
/**
 * Card-reading settings UI — the redesigned panel (Nuxt UI components).
 *
 * Runs in the Nuxt test environment so the real UButton / UInput / USelect /
 * UModal / UCard / UBadge components resolve (they are auto-imported, aliased
 * to #build/ui/* — impossible to mount in plain happy-dom).
 *
 * Covers Batman's flow: select game type → filterable/sortable preset list →
 * edit → save/update (custom) or copy (hard default) → create new preset,
 * plus the slot editor that moved into the panel.
 */
import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import USelect from '@nuxt/ui/components/Select.vue'
import CardReadingSettingsPanel from '../../app/components/card-reading/SettingsPanel.vue'
import CardReadingSetup from '../../app/components/card-reading/Setup.vue'
import { SLOT_PALETTE } from '../../layers/trivia/app/utils/card-reading'
import {
  defaultCardReadingPresets,
  defaultCardReadingSettings,
  normaliseCardReadingSettings
} from '../../layers/trivia/app/utils/card-reading-settings'
import type { CardReadingPreset } from '../../layers/trivia/app/utils/card-reading-settings'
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

function customPreset(id: string, name: string, patch: Partial<ReturnType<typeof defaultCardReadingSettings>> = {}): CardReadingPreset {
  return {
    id,
    name,
    builtIn: false,
    settings: normaliseCardReadingSettings({ ...defaultCardReadingSettings(), ...patch }),
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000
  }
}

/** Mount the settings panel with sane defaults for the preset picker. */
async function mountPanel(props: Record<string, unknown> = {}) {
  return mountSuspended(CardReadingSettingsPanel, {
    props: {
      settings: defaultCardReadingSettings(),
      available: bank.length,
      questions: bank,
      presets: defaultCardReadingPresets(),
      activePresetId: null,
      ...props
    }
  })
}

/** Open a preset's editor the way a user does: press its USE/EDIT button. */
async function openEditor(wrapper: Awaited<ReturnType<typeof mountSuspended>>, presetId: string) {
  const card = wrapper.find(`[data-preset="${presetId}"]`)
  expect(card.exists()).toBe(true)
  const btn = card.findAll('button').find(b => ['USE', 'EDIT'].includes(b.text().trim().toUpperCase()))
  expect(btn).toBeTruthy()
  await btn!.trigger('click')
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

describe('card-reading settings — preset picker (game type → list)', () => {
  it('lists the default presets with a DEFAULT badge and locked-by-design metadata', async () => {
    const wrapper = await mountPanel()

    const cards = wrapper.findAll('.gg-cset__preset-card')
    expect(cards).toHaveLength(3)
    expect(wrapper.text()).toContain('FRIENDS TRIVIA 6')
    expect(wrapper.text()).toContain('FRIENDS TRIVIA 10')
    expect(wrapper.text()).toContain('MIXED TRIVIA 6')
    expect(wrapper.findAll('.gg-cset__preset-card--default')).toHaveLength(3)
    expect(wrapper.text()).toContain('DEFAULT')
    expect(wrapper.text()).toContain('SHIPS WITH THE GAME')
    // A default preset has no DELETE — it can only be copied.
    expect(wrapper.find('[aria-label="Delete Friends Trivia 6"]').exists()).toBe(false)
    expect(wrapper.find('[aria-label="Copy Friends Trivia 6"]').exists()).toBe(true)
    // No preset is active yet → the hand-made set-up can be opened.
    expect(wrapper.find('[aria-label="Edit current set-up"]').exists()).toBe(true)
  })

  it('filters the list by name and by preset summary', async () => {
    const wrapper = await mountPanel({
      presets: [...defaultCardReadingPresets(), customPreset('custom-friday-night', 'Friday Night')]
    })

    const search = wrapper.find('#gg-cset-preset-search')
    await search.setValue('friday')
    expect(wrapper.findAll('.gg-cset__preset-card')).toHaveLength(1)
    expect(wrapper.text()).toContain('FRIDAY NIGHT')

    // Summary text is searchable too ("10 PER CARD" only matches Friends 10).
    await search.setValue('10 per card')
    expect(wrapper.findAll('.gg-cset__preset-card')).toHaveLength(1)
    expect(wrapper.text()).toContain('FRIENDS TRIVIA 10')

    await search.setValue('nothing-like-this')
    expect(wrapper.findAll('.gg-cset__preset-card')).toHaveLength(0)
    expect(wrapper.find('[data-presets-empty]').exists()).toBe(true)
  })

  it('sorts the list by name and by recently saved', async () => {
    const older = customPreset('custom-older', 'Zebra Night', {})
    const newer = { ...customPreset('custom-newer', 'Alpha Night', {}), updatedAt: 1_800_000_000_000 }
    const wrapper = await mountPanel({
      presets: [...defaultCardReadingPresets(), older, newer]
    })

    const sort = wrapper.findAllComponents(USelect)[1]
    expect(sort).toBeTruthy()

    await sort.vm.$emit('update:modelValue', 'name')
    let names = wrapper.findAll('.gg-cset__preset-name').map(node => node.text())
    expect(names).toEqual(['ALPHA NIGHT', 'FRIENDS TRIVIA 10', 'FRIENDS TRIVIA 6', 'MIXED TRIVIA 6', 'ZEBRA NIGHT'])

    await sort.vm.$emit('update:modelValue', 'recent')
    names = wrapper.findAll('.gg-cset__preset-name').map(node => node.text())
    // Newest custom preset first; built-ins (no timestamp) drop to the bottom.
    expect(names[0]).toBe('ALPHA NIGHT')
    expect(names[1]).toBe('ZEBRA NIGHT')

    await sort.vm.$emit('update:modelValue', 'default-first')
    names = wrapper.findAll('.gg-cset__preset-name').map(node => node.text())
    expect(names.slice(0, 3)).toEqual(['FRIENDS TRIVIA 6', 'FRIENDS TRIVIA 10', 'MIXED TRIVIA 6'])
  })

  it('narrows the list by game type (series) and keeps mixed presets', async () => {
    const wrapper = await mountPanel()

    const gameType = wrapper.findAllComponents(USelect)[0]
    expect(gameType).toBeTruthy()
    // The bank only holds Friends questions → "All Games" + Friends Trivia.
    const items = gameType.props('items') as { id: string, label: string }[]
    expect(items[0]?.label).toBe('All Games')
    // The synthetic bank holds Friends + Big Bang Theory questions.
    expect(items.map(item => item.label).sort()).toEqual(['All Games', 'Big Bang Theory Trivia', 'Friends Trivia'])

    await gameType.vm.$emit('update:modelValue', 'friends')
    // Friends-targeted presets + the mixed one (a slot with no series tag deals from every game).
    expect(wrapper.findAll('.gg-cset__preset-card').length).toBe(3)
  })
})

describe('card-reading settings — quick pick, locked defaults, copy flow', () => {
  it('quick-picks a preset (USE) and opens its settings', async () => {
    const wrapper = await mountPanel()

    await openEditor(wrapper, 'friends-10')

    expect(wrapper.emitted('apply-preset')).toEqual([['friends-10']])
    // The editor stage opened for the applied preset.
    expect(wrapper.find('.gg-cset__editor-head').exists()).toBe(true)
    expect(wrapper.find('#gg-cset-per-card').exists()).toBe(true)
  })

  it('locks a default preset: no name field, no SAVE, controls disabled, copy offered', async () => {
    const wrapper = await mountPanel({
      settings: normaliseCardReadingSettings({ ...defaultCardReadingSettings(), questionsPerCard: 6, slotTags: Array.from({ length: 6 }, () => ['friends']) }),
      activePresetId: 'friends-6'
    })

    await openEditor(wrapper, 'friends-6')

    expect(wrapper.find('[data-locked]').exists()).toBe(true)
    expect(wrapper.text()).toContain('CANNOT BE ALTERED')
    // No rename field and no SAVE/DELETE while a default preset is active.
    expect(wrapper.find('#gg-cset-preset-name').exists()).toBe(false)
    expect(wrapper.find('[aria-label="Save preset"]').exists()).toBe(false)
    expect(wrapper.find('[aria-label="Delete preset"]').exists()).toBe(false)
    // The editor controls are disabled.
    expect(wrapper.find('#gg-cset-per-card').attributes('disabled')).toBeDefined()
    expect(wrapper.find('[aria-label="Slot 1: BLUE"]').attributes('disabled')).toBeDefined()
    // Copy & edit is the way out.
    expect(wrapper.find('[aria-label="Copy preset and edit"]').exists()).toBe(true)
  })

  it('copies a default preset: name dialog prefilled, confirm emits apply-preset + save-preset', async () => {
    const wrapper = await mountPanel()

    await wrapper.find('[aria-label="Copy Friends Trivia 6"]').trigger('click')

    expect(dialogEl<HTMLInputElement>('#gg-cset-name-input').value).toBe('Friends Trivia 6 COPY')

    await clickDialog('.gg-cset__name-save')

    expect(wrapper.emitted('apply-preset')).toEqual([['friends-6']])
    expect(wrapper.emitted('save-preset')).toEqual([['Friends Trivia 6 COPY']])
  })

  it('starts a new preset from scratch through the name dialog', async () => {
    const wrapper = await mountPanel()

    await wrapper.find('[aria-label="New preset"]').trigger('click')
    expect(dialogEl<HTMLInputElement>('#gg-cset-name-input').value).toBe('')

    // Empty name → confirm disabled.
    expect(dialogButtonDisabled('.gg-cset__name-save')).toBe(true)

    await typeInDialog('#gg-cset-name-input', 'Sunday Night')
    expect(dialogButtonDisabled('.gg-cset__name-save')).toBe(false)
    await clickDialog('.gg-cset__name-save')

    expect(wrapper.emitted('save-preset')).toEqual([['Sunday Night']])
  })

  it('refuses a new preset named after a default preset', async () => {
    const wrapper = await mountPanel()

    await wrapper.find('[aria-label="New preset"]').trigger('click')
    await typeInDialog('#gg-cset-name-input', 'Friends Trivia 6')

    expect(document.querySelector('[data-name-clash]')).toBeTruthy()
    expect(dialogButtonDisabled('.gg-cset__name-save')).toBe(true)
    await clickDialog('.gg-cset__name-save')
    expect(wrapper.emitted('save-preset')).toBeUndefined()
  })

  it('warns when the typed name replaces an existing custom preset', async () => {
    const wrapper = await mountPanel({
      presets: [...defaultCardReadingPresets(), customPreset('custom-friday-night', 'Friday Night')]
    })

    await wrapper.find('[aria-label="New preset"]').trigger('click')
    await typeInDialog('#gg-cset-name-input', 'Friday Night')

    expect(document.querySelector('[data-name-replace]')).toBeTruthy()
  })
})

describe('card-reading settings — custom preset: edit, save, save as new, delete', () => {
  const custom = customPreset('custom-friday-night', 'Friday Night')

  it('shows a custom preset with its name, SAVE gated on changes, and a confirm before overwrite', async () => {
    const wrapper = await mountPanel({
      settings: custom.settings,
      presets: [...defaultCardReadingPresets(), custom],
      activePresetId: 'custom-friday-night'
    })

    await openEditor(wrapper, 'custom-friday-night')

    const name = wrapper.find('#gg-cset-preset-name')
    expect((name.element as HTMLInputElement).value).toBe('Friday Night')
    // Nothing changed yet → SAVE is disabled.
    expect((wrapper.find('[aria-label="Save preset"]').element as HTMLButtonElement).disabled).toBe(true)

    // Hand-edit a control → SAVE arms up. The page echoes the change back as a prop.
    await wrapper.find('#gg-cset-per-card').setValue('8')
    await wrapper.setProps({ settings: normaliseCardReadingSettings({ ...custom.settings, questionsPerCard: 8 }) })
    const save = wrapper.find('[aria-label="Save preset"]')
    expect((save.element as HTMLButtonElement).disabled).toBe(false)

    // SAVE asks first (confirm dialog), then emits update-preset.
    await save.trigger('click')
    expect(wrapper.emitted('update-preset')).toBeUndefined()
    await clickDialog('.gg-cset__confirm-yes')
    expect(wrapper.emitted('update-preset')).toEqual([['custom-friday-night', 'Friday Night']])
  })

  it('renames a custom preset and saves the new name with it', async () => {
    const wrapper = await mountPanel({
      settings: custom.settings,
      presets: [...defaultCardReadingPresets(), custom],
      activePresetId: 'custom-friday-night'
    })

    await openEditor(wrapper, 'custom-friday-night')
    await wrapper.find('#gg-cset-preset-name').setValue('Saturday Night')
    await wrapper.find('[aria-label="Save preset"]').trigger('click')
    await clickDialog('.gg-cset__confirm-yes')

    expect(wrapper.emitted('update-preset')).toEqual([['custom-friday-night', 'Saturday Night']])
  })

  it('saves a copy under a new name without touching the original', async () => {
    const wrapper = await mountPanel({
      settings: custom.settings,
      presets: [...defaultCardReadingPresets(), custom],
      activePresetId: 'custom-friday-night'
    })

    await openEditor(wrapper, 'custom-friday-night')
    await wrapper.find('[aria-label="Save as new preset"]').trigger('click')

    expect(dialogEl<HTMLInputElement>('#gg-cset-name-input').value).toBe('Friday Night COPY')
    await clickDialog('.gg-cset__name-save')

    expect(wrapper.emitted('save-preset')).toEqual([['Friday Night COPY']])
    expect(wrapper.emitted('update-preset')).toBeUndefined()
  })

  it('deletes a custom preset only after the confirm dialog', async () => {
    const wrapper = await mountPanel({
      settings: custom.settings,
      presets: [...defaultCardReadingPresets(), custom],
      activePresetId: 'custom-friday-night'
    })

    await openEditor(wrapper, 'custom-friday-night')
    await wrapper.find('[aria-label="Delete preset"]').trigger('click')
    expect(wrapper.emitted('delete-preset')).toBeUndefined()

    await clickDialog('.gg-cset__confirm-yes')
    expect(wrapper.emitted('delete-preset')).toEqual([['custom-friday-night']])
  })

  it('cancelling the confirm dialog leaves the preset alone', async () => {
    const wrapper = await mountPanel({
      settings: custom.settings,
      presets: [...defaultCardReadingPresets(), custom],
      activePresetId: 'custom-friday-night'
    })

    await openEditor(wrapper, 'custom-friday-night')
    await wrapper.find('[aria-label="Delete preset"]').trigger('click')
    await clickDialog('.gg-cset__confirm-cancel')

    expect(wrapper.emitted('delete-preset')).toBeUndefined()
  })
})

describe('card-reading settings — slot editor (colours, titles, tags, reorder, forecast)', () => {
  const custom = customPreset('custom-mine', 'Mine')

  async function mountEditor(settingsPatch: Record<string, unknown> = {}, props: Record<string, unknown> = {}) {
    const merged = {
      settings: normaliseCardReadingSettings(settingsPatch),
      presets: [...defaultCardReadingPresets(), custom],
      activePresetId: 'custom-mine' as string | null,
      ...props
    }
    const wrapper = await mountPanel(merged)
    if (merged.activePresetId === null) {
      // Hand-made set-up: the editor opens from the "edit current set-up" button.
      await wrapper.find('[aria-label="Edit current set-up"]').trigger('click')
    }
    else {
      await openEditor(wrapper, merged.activePresetId)
    }
    return wrapper
  }

  it('shows one colour row per question slot with the whole palette', async () => {
    const wrapper = await mountEditor({ questionsPerCard: 3, turns: 2 }, { activePresetId: null, presets: defaultCardReadingPresets() })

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
    const wrapper = await mountEditor({ questionsPerCard: 6, turns: 6 }, { questions: [], available: 10, presets: [...defaultCardReadingPresets(), custom] })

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
    const wrapper = await mountEditor({ questionsPerCard: 2 }, { activePresetId: null, presets: defaultCardReadingPresets() })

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
    const wrapper = await mountEditor({ questionsPerCard: 2 }, { activePresetId: null, presets: defaultCardReadingPresets() })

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

describe('card-reading — settings panel inside the setup screen', () => {
  const counts = { all: 727, easy: 182, medium: 240, hard: 305 }

  it('opens the settings panel from the setup screen and shows the preset flow', async () => {
    const wrapper = await mountSuspended(CardReadingSetup, {
      props: { counts, settings: defaultCardReadingSettings(), presets: defaultCardReadingPresets() }
    })

    expect(wrapper.find('.gg-cset').exists()).toBe(false)

    await wrapper.find('.gg-setup__settings-toggle').trigger('click')

    expect(wrapper.find('.gg-setup__settings-toggle').attributes('aria-expanded')).toBe('true')
    expect(wrapper.find('.gg-cset').exists()).toBe(true)
    // Stage 1 is the picker: game type + presets.
    expect(wrapper.text()).toContain('GAME TYPE')
    expect(wrapper.text()).toContain('PRESETS')
    expect(wrapper.text()).toContain('FRIENDS TRIVIA 6')
  })

  it('applies a default preset from the picker and emits preset-applied + update:settings', async () => {
    const wrapper = await mountSuspended(CardReadingSetup, {
      props: {
        counts: { all: 6, easy: 2, medium: 2, hard: 2 },
        questions: bank,
        presets: defaultCardReadingPresets()
      }
    })

    await wrapper.find('.gg-setup__settings-toggle').trigger('click')
    await openEditor(wrapper, 'friends-10')

    expect(wrapper.emitted('preset-applied')).toEqual([['friends-10']])
    const emitted = wrapper.emitted('update:settings')?.at(-1)?.[0] as { questionsPerCard: number, slotTags: string[][] }
    expect(emitted.questionsPerCard).toBe(10)
    expect(emitted.slotTags.slice(0, 10)).toEqual(Array.from({ length: 10 }, () => ['friends']))
    expect(wrapper.findAll('.gg-cset__slot')).toHaveLength(10)
  })

  it('emits save-preset from the panel (new preset through the name dialog)', async () => {
    const wrapper = await mountSuspended(CardReadingSetup, {
      props: {
        counts: { all: 6, easy: 2, medium: 2, hard: 2 },
        questions: bank,
        presets: [...defaultCardReadingPresets(), customPreset('custom-mine', 'Mine')],
        activePresetId: 'custom-mine'
      }
    })

    await wrapper.find('.gg-setup__settings-toggle').trigger('click')
    await openEditor(wrapper, 'custom-mine')
    await wrapper.find('[aria-label="Save as new preset"]').trigger('click')
    await typeInDialog('#gg-cset-name-input', 'Mine')
    await clickDialog('.gg-cset__name-save')

    expect(wrapper.emitted('save-preset')).toEqual([['Mine']])
  })

  it('emits update-preset + delete-preset from the panel for a custom preset', async () => {
    const wrapper = await mountSuspended(CardReadingSetup, {
      props: {
        counts: { all: 6, easy: 2, medium: 2, hard: 2 },
        questions: bank,
        presets: [...defaultCardReadingPresets(), customPreset('custom-mine', 'Mine')],
        activePresetId: 'custom-mine'
      }
    })

    await wrapper.find('.gg-setup__settings-toggle').trigger('click')
    await openEditor(wrapper, 'custom-mine')

    await wrapper.find('#gg-cset-turns').setValue('2')
    await wrapper.find('[aria-label="Save preset"]').trigger('click')
    await clickDialog('.gg-cset__confirm-yes')
    expect(wrapper.emitted('update-preset')).toEqual([['custom-mine', 'Mine']])

    await wrapper.find('[aria-label="Delete preset"]').trigger('click')
    await clickDialog('.gg-cset__confirm-yes')
    expect(wrapper.emitted('delete-preset')).toEqual([['custom-mine']])
  })

  it('numbers edits in the settings panel re-forecast the pack', async () => {
    const wrapper = await mountSuspended(CardReadingSetup, {
      props: { counts, settings: defaultCardReadingSettings(), presets: defaultCardReadingPresets() }
    })
    await wrapper.find('.gg-setup__settings-toggle').trigger('click')
    await openEditor(wrapper, 'friends-6')

    expect(wrapper.find('[data-forecast="usage"]').text()).toBe('USING 6 × 6 = 36 QUESTIONS OUT OF 727 AVAILABLE')
    expect(wrapper.find('[data-forecast="pack"]').text()).toBe('727 ÷ 6 = 121 POTENTIAL CARDS (MAX 121 TURNS)')

    await wrapper.find('#gg-cset-per-card').setValue('10')
    await wrapper.find('#gg-cset-turns').setValue('12')

    expect(wrapper.text()).toContain('12 CARDS · 120 QUESTIONS')
    expect(wrapper.find('[data-forecast="usage"]').text()).toBe('USING 10 × 12 = 120 QUESTIONS OUT OF 727 AVAILABLE')
    expect(wrapper.find('[data-forecast="pack"]').text()).toBe('727 ÷ 10 = 72 POTENTIAL CARDS (MAX 72 TURNS)')
  })

  it('clamps turns down to what the pack can build', async () => {
    const wrapper = await mountSuspended(CardReadingSetup, {
      props: {
        counts: { all: 10, easy: 2, medium: 4, hard: 4 },
        settings: defaultCardReadingSettings(),
        presets: defaultCardReadingPresets(),
        activePresetId: null
      }
    })
    await wrapper.find('.gg-setup__settings-toggle').trigger('click')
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
        presets: defaultCardReadingPresets()
      }
    })

    expect(wrapper.text()).toContain('2 CARDS · 6 QUESTIONS')
    await wrapper.find('.gg-setup__settings-toggle').trigger('click')
    await wrapper.find('[aria-label="Edit current set-up"]').trigger('click')
    await wrapper.find('[aria-label="Reset to defaults"]').trigger('click')

    expect(wrapper.emitted('reset-settings')).toHaveLength(1)
    const emitted = wrapper.emitted('update:settings')?.at(-1)?.[0] as { questionsPerCard: number, turns: number, difficulty: string }
    expect(emitted.questionsPerCard).toBe(6)
    expect(emitted.turns).toBe(6)
    expect(emitted.difficulty).toBe('all')
    expect(wrapper.text()).toContain('6 CARDS · 36 QUESTIONS')
  })

  it('keeps a custom preset selected while it is edited, so SAVE writes back over it', async () => {
    const mine = customPreset('custom-mine', 'Mine')
    const wrapper = await mountSuspended(CardReadingSetup, {
      props: {
        counts: { all: 6, easy: 2, medium: 2, hard: 2 },
        questions: bank,
        settings: mine.settings,
        presets: [...defaultCardReadingPresets(), mine],
        activePresetId: 'custom-mine'
      }
    })
    await wrapper.find('.gg-setup__settings-toggle').trigger('click')
    await openEditor(wrapper, 'custom-mine')

    await wrapper.find('#gg-cset-turns').setValue('2')

    // Still on the custom preset — the editor keeps its SAVE button.
    const applied = wrapper.emitted('preset-applied') ?? []
    expect(applied.length).toBeGreaterThan(0)
    expect(applied.at(-1)).toEqual(['custom-mine'])
    expect(wrapper.find('[aria-label="Save preset"]').exists()).toBe(true)
  })

  it('detaches from a default preset when the deck is hand-edited outside the panel', async () => {
    const wrapper = await mountSuspended(CardReadingSetup, {
      props: {
        counts: { all: 6, easy: 2, medium: 2, hard: 2 },
        questions: bank,
        settings: defaultCardReadingPresets()[0]!.settings,
        presets: defaultCardReadingPresets(),
        activePresetId: 'friends-6'
      }
    })

    await wrapper.find('[aria-label="Fewer turns"]').trigger('click')

    // A default preset can never be altered → the table is off it now.
    expect(wrapper.emitted('preset-applied')?.at(-1)).toEqual([null])
  })

  it('moves a slot with its colour and tag filter when reordered, and stays off any preset', async () => {
    const settings = normaliseCardReadingSettings({
      questionsPerCard: 2,
      colours: ['#111111', '#222222'],
      slotTags: [['friends'], ['bbt']]
    })
    const wrapper = await mountSuspended(CardReadingSetup, {
      props: { counts: { all: 6, easy: 2, medium: 2, hard: 2 }, settings, questions: bank, presets: defaultCardReadingPresets() }
    })
    await wrapper.find('.gg-setup__settings-toggle').trigger('click')
    await wrapper.find('[aria-label="Edit current set-up"]').trigger('click')

    await wrapper.find('[aria-label="Move slot 1 later"]').trigger('click')

    const emitted = wrapper.emitted('update:settings')?.at(-1)?.[0] as { colours: string[], slotTags: string[][] }
    expect(emitted.colours.slice(0, 2)).toEqual(['#222222', '#111111'])
    expect(emitted.slotTags.slice(0, 2)).toEqual([['bbt'], ['friends']])
    expect(wrapper.emitted('preset-applied')?.at(-1)).toEqual([null])
  })
})
