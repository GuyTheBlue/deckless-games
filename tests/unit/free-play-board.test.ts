// @vitest-environment nuxt
import { describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import FreePlayBoard from '../../app/components/free-play/Board.vue'
import { useFreePlay } from '../../app/composables/useFreePlay'
import { useQuestions } from '../../app/composables/useQuestions'
import type { FreePlayConfig } from '../../app/composables/useFreePlay'

/**
 * Free Play table walkthrough: the composable holds the session, the Board
 * renders the roster + the single card in the middle + the stats board. Drives
 * the real UI: tap a player icon → turn switches, reveal → mark, END TURN walks
 * the table, NEXT CARD, FINISH DECK → stats summary → RESHUFFLE.
 */
const CONFIG: FreePlayConfig = {
  difficulty: 'all',
  questionsPerCard: 3,
  turns: 2,
  players: [
    { name: 'Alice', colour: '#F44336' },
    { name: 'Bob', colour: '#2196F3' },
    { name: 'Cara', colour: '#4CAF50' }
  ],
  playerOrder: 'default'
}

const Harness = defineComponent({
  components: { FreePlayBoard },
  setup() {
    const fp = useFreePlay()
    const bank = useQuestions()
    return () => h('div', [
      // The bank loads from PocketBase asynchronously — the count is the signal
      // mountTable waits on before dealing.
      h('span', { 'data-bank': String(bank.total.value) }, String(bank.total.value)),
      h('button', { 'data-start': '', onClick: () => fp.start(CONFIG) }, 'start'),
      h('button', { 'data-clear': '', onClick: () => fp.clear() }, 'clear'),
      h(FreePlayBoard, { onNewGame: () => {} })
    ])
  }
})

/** The question bank loads asynchronously (PocketBase) — wait until it is in. */
async function waitForBank(wrapper: ReturntypeofMount) {
  await vi.waitFor(() => {
    expect(wrapper.find('[data-bank]').text()).not.toBe('0')
  }, { timeout: 15000 })
}

async function mountTable() {
  const wrapper = await mountSuspended(Harness)
  await waitForBank(wrapper)
  await wrapper.find('[data-start]').trigger('click')
  await nextTick()
  return wrapper
}

/** Same table, dealt with per-slot titles and colours (what the setup screen sends). */
const TITLED_CONFIG: FreePlayConfig = {
  ...CONFIG,
  colours: ['#F44336', '#2196F3', '#4CAF50'],
  slotTitles: ['Season 1', 'Season 2', 'Season 3']
}

const TitledHarness = defineComponent({
  components: { FreePlayBoard },
  setup() {
    const fp = useFreePlay()
    const bank = useQuestions()
    return () => h('div', [
      h('span', { 'data-bank': String(bank.total.value) }, String(bank.total.value)),
      h('button', { 'data-start': '', onClick: () => fp.start(TITLED_CONFIG) }, 'start'),
      h(FreePlayBoard, { onNewGame: () => {} })
    ])
  }
})

function button(wrapper: ReturntypeofMount, text: string) {
  const found = wrapper.findAll('button').find(node => node.text().includes(text))
  if (!found) throw new Error(`no button matching "${text}"`)
  return found
}

type ReturntypeofMount = Awaited<ReturnType<typeof mountSuspended>>

describe('Free Play table (Board + composable)', () => {
  it('deals one card in the middle with every player on the roster', async () => {
    const wrapper = await mountTable()

    expect(wrapper.findAll('.gg-fpplayer')).toHaveLength(3)
    expect(wrapper.find('.gg-fpcard').exists()).toBe(true)
    expect(wrapper.find('[data-question-counter]').text()).toBe('QUESTION 1 OF 3 ON THIS CARD')
    expect(wrapper.find('[data-deck-progress]').text()).toContain('CARD 1 OF 2')
    // Alice reads first, Bob answers first; Cara is NEXT.
    const tiles = wrapper.findAll('.gg-fpplayer')
    expect(tiles[0]?.text()).toContain('READING')
    expect(tiles[1]?.text()).toContain('ANSWERING')
    expect(tiles[2]?.text()).toContain('NEXT')
  }, 20_000)

  it('shows the slot title on the card in play and flags an answered question with a tick / cross', async () => {
    const wrapper = await mountSuspended(TitledHarness)
    await waitForBank(wrapper)
    await wrapper.find('[data-start]').trigger('click')
    await nextTick()

    // The slot title rides on the card in play and follows the question pager.
    expect(wrapper.find('[data-slot-title]').text()).toBe('Season 1')
    await wrapper.find('[aria-label="Next question"]').trigger('click')
    await nextTick()
    expect(wrapper.find('[data-slot-title]').text()).toBe('Season 2')

    // Marking shows the ✓ badge — the dot keeps its slot colour, no state class.
    await button(wrapper, 'REVEAL ANSWER').trigger('click')
    await nextTick()
    await wrapper.find('[data-mark="correct"]').trigger('click')
    await nextTick()

    const dots = wrapper.findAll('.gg-fpcard__q')
    expect(dots[1]?.find('.gg-fpcard__q-mark').text()).toBe('✓')
    expect(dots[1]?.classes()).not.toContain('gg-fpcard__q--correct')
    expect(dots[1]?.attributes('style')).toContain('#2196F3')

    // Marking the next question WRONG swaps to the ✗ badge; both badges coexist.
    await wrapper.find('[aria-label="Next question"]').trigger('click')
    await nextTick()
    expect(wrapper.find('[data-slot-title]').text()).toBe('Season 3')
    await button(wrapper, 'REVEAL ANSWER').trigger('click')
    await nextTick()
    await wrapper.find('[data-mark="wrong"]').trigger('click')
    await nextTick()

    const after = wrapper.findAll('.gg-fpcard__q')
    expect(after[1]?.find('.gg-fpcard__q-mark').text()).toBe('✓')
    expect(after[2]?.find('.gg-fpcard__q-mark').text()).toBe('✗')
    expect(after[2]?.classes()).not.toContain('gg-fpcard__q--wrong')
  }, 20_000)

  it('switches the answerer by tapping a player icon and credits the stats to them', async () => {
    const wrapper = await mountTable()

    await wrapper.find('[data-player-answerer="2"]').trigger('click')
    await nextTick()
    expect(wrapper.findAll('.gg-fpplayer')[2]?.text()).toContain('ANSWERING')

    await button(wrapper, 'REVEAL ANSWER').trigger('click')
    await nextTick()
    await wrapper.find('[data-mark="correct"]').trigger('click')
    await nextTick()

    const cara = wrapper.find('[data-stat-player="player-3"]')
    expect(cara.find('[data-stat-correct]').text()).toBe('1')
    expect(cara.find('[data-stat-total]').text()).toBe('1')

    // Switch to Alice for the next question — Cara's stat stays.
    await wrapper.find('[data-player-answerer="0"]').trigger('click')
    await nextTick()
    await wrapper.find('[aria-label="Next question"]').trigger('click')
    await nextTick()
    expect(wrapper.find('[data-question-counter]').text()).toBe('QUESTION 2 OF 3 ON THIS CARD')
    await button(wrapper, 'REVEAL ANSWER').trigger('click')
    await nextTick()
    await wrapper.find('[data-mark="wrong"]').trigger('click')
    await nextTick()

    expect(wrapper.find('[data-stat-player="player-1"]').find('[data-stat-wrong]').text()).toBe('1')
    expect(wrapper.find('[data-stat-player="player-3"]').find('[data-stat-correct]').text()).toBe('1')
    expect(wrapper.find('[data-total-correct]').text()).toBe('1')
    expect(wrapper.find('[data-total-wrong]').text()).toBe('1')
  }, 20_000)

  it('hands the (unrevealed) question on, keeps the reader and walks the answerer on END TURN', async () => {
    const wrapper = await mountTable()

    // Cara reads the card; Bob answers.
    await wrapper.find('[data-player-reader="2"]').trigger('click')
    await nextTick()
    await wrapper.find('[aria-label="Next question"]').trigger('click')
    await nextTick()
    await button(wrapper, 'REVEAL ANSWER').trigger('click')
    await nextTick()
    await wrapper.find('[data-mark="wrong"]').trigger('click')
    await nextTick()

    const endTurn = wrapper.find('[aria-label="End turn"]')
    expect(endTurn.text()).toContain('CARA')

    await endTurn.trigger('click')
    await nextTick()

    // Turn moved on to Cara, the card went back to its first question, reader kept.
    const tiles = wrapper.findAll('.gg-fpplayer')
    expect(tiles[2]?.text()).toContain('ANSWERING')
    expect(tiles[2]?.text()).toContain('READING')
    expect(wrapper.find('[data-question-counter]').text()).toBe('QUESTION 1 OF 3 ON THIS CARD')
    // Bob's wrong mark survived the turn switch.
    expect(wrapper.find('[data-stat-player="player-2"]').find('[data-stat-wrong]').text()).toBe('1')
  }, 20_000)

  it('steps to the next card, finishes the deck on the last card and reshuffles the same setup', async () => {
    const wrapper = await mountTable()

    await wrapper.find('[aria-label="Next card"]').trigger('click')
    await nextTick()
    expect(wrapper.find('[data-deck-progress]').text()).toContain('CARD 2 OF 2')
    expect(wrapper.find('[aria-label="Next card"]').exists()).toBe(false)

    // Mark one question so the stats summary has something to show.
    await button(wrapper, 'REVEAL ANSWER').trigger('click')
    await nextTick()
    await wrapper.find('[data-mark="correct"]').trigger('click')
    await nextTick()

    await wrapper.find('[data-finish-deck]').trigger('click')
    await nextTick()

    const summary = wrapper.text()
    expect(summary).toContain('DECK COMPLETE — STATS')
    expect(summary).toContain('1 / 1 CORRECT')
    expect(wrapper.find('[data-stat-player="player-2"]').find('[data-stat-correct]').text()).toBe('1')

    // RESHUFFLE: same deck, same setup, a fresh shuffle (stats back to zero).
    await wrapper.find('[data-reshuffle]').trigger('click')
    await nextTick()
    expect(wrapper.find('.gg-fpcard').exists()).toBe(true)
    expect(wrapper.find('[data-deck-progress]').text()).toContain('CARD 1 OF 2')
    expect(wrapper.find('[data-stat-player="player-2"]').find('[data-stat-correct]').text()).toBe('0')
    expect(wrapper.findAll('.gg-fpplayer')).toHaveLength(3)
  }, 20_000)
})
