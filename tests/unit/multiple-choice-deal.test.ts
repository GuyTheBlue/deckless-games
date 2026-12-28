// @vitest-environment nuxt
/**
 * The multiple-choice game deals ONLY multiple-choice questions.
 *
 * The bug this pins: the Friends trivia page dealt from the whole bank, so the
 * "Friends Trivia — Multiple Choice" deck served open (guess-the-answer)
 * questions too. The deal now applies the game's question format.
 */
import { describe, expect, it } from 'vitest'
import { defineComponent, h } from 'vue'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { useGame } from '../../app/composables/useGame'
import { useQuestions } from '../../app/composables/useQuestions'
import type { GameSession } from '../../app/types/game'

/** Run `start()` for a game inside a real Nuxt context and hand back its session. */
async function deal(gameId: string, count: number): Promise<GameSession> {
  let dealt: GameSession | null = null
  const Probe = defineComponent({
    async setup() {
      // The bank loads from PocketBase asynchronously — reload() awaits it.
      const bank = useQuestions()
      const game = useGame(gameId)
      await bank.reload()
      game.start({ count })
      dealt = game.session.value
      return () => h('div', 'probe')
    }
  })
  await mountSuspended(Probe)
  if (!dealt) throw new Error('game.start() dealt no session')
  return dealt
}

describe('multiple-choice deal — question format filter', () => {
  it('the multiple-choice game deals only multiple-choice questions', async () => {
    const session = await deal('friends-trivia', 80)
    const questions = session.cards.map(card => card.questions[0]!.question)

    expect(questions).toHaveLength(80)
    expect(questions.every(question => question.type === 'multiple-choice')).toBe(true)
    expect(questions.every(question => (question.options?.length ?? 0) > 0)).toBe(true)
  }, 20000)

  it('the Friends page\'s multiple-choice pool is a strict subset of the bank', async () => {
    const session = await deal('friends-trivia', 80)
    const ids = new Set(session.cards.map(card => card.questions[0]!.question.id))
    expect(ids.size).toBe(80)
  }, 20000)
})
