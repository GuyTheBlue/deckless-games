import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import AnswerList from '../../app/components/game/AnswerList.vue'

const OPTIONS = ['Drums', 'Guitar', 'Violin', 'Piano']

describe('game/AnswerList.vue', () => {
  it('renders one button per option, lettered A) B) C) D)', () => {
    const wrapper = mount(AnswerList, {
      props: { options: OPTIONS, answer: 'Guitar', revealed: false, selected: null }
    })

    const buttons = wrapper.findAll('button')
    expect(buttons).toHaveLength(4)
    expect(buttons.map(b => b.text())).toEqual(['A) Drums', 'B) Guitar', 'C) Violin', 'D) Piano'])
    expect(buttons.map(b => b.attributes('data-option-letter'))).toEqual(['A', 'B', 'C', 'D'])
  })

  it('emits the chosen option', async () => {
    const wrapper = mount(AnswerList, {
      props: { options: OPTIONS, answer: 'Guitar', revealed: false, selected: null }
    })

    await wrapper.findAll('button')[1]?.trigger('click')
    expect(wrapper.emitted('select')?.[0]).toEqual(['Guitar'])
  })

  it('locks the buttons and marks the correct answer once revealed', () => {
    const wrapper = mount(AnswerList, {
      props: { options: OPTIONS, answer: 'Guitar', revealed: true, selected: 'Drums' }
    })

    const buttons = wrapper.findAll('button')
    expect(buttons.every(b => b.attributes('disabled') !== undefined)).toBe(true)
    expect(buttons[1]?.classes()).toContain('gg-answers__btn--correct')
    expect(buttons[1]?.text()).toBe('B) Guitar')
    expect(buttons[0]?.classes()).toContain('gg-answers__btn--wrong')
  })
})
