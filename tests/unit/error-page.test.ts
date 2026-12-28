// @vitest-environment nuxt
/**
 * Retro error page (app/error.vue).
 *
 * Runs in the Nuxt test environment so UApp resolves. Covers the card's asks:
 *   1. 404 and 500 each get their own code, label and message;
 *   2. the skull sprite is real pixel art (16x12 grid, crisp single-unit rects);
 *   3. PRESS START and GO HOME both recover through clearError({ redirect: '/' });
 *   4. the failed URL is shown from useRoute().fullPath (not error.url).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { mountSuspended, mockNuxtImport } from '@nuxt/test-utils/runtime'
import type { NuxtError } from '#app'
import ErrorPage from '../../app/error.vue'

const { clearErrorMock, routeState } = vi.hoisted(() => ({
  clearErrorMock: vi.fn(),
  routeState: { fullPath: '/missing-page' }
}))

mockNuxtImport('clearError', () => clearErrorMock)

const routeReactive = reactive(routeState)
mockNuxtImport('useRoute', () => () => routeReactive)

const mounted: Array<{ unmount: () => void }> = []

afterEach(() => {
  while (mounted.length) mounted.pop()!.unmount()
})

beforeEach(() => {
  clearErrorMock.mockReset()
  routeState.fullPath = '/missing-page'
})

function errorFor(statusCode: number, message = 'error') {
  return { statusCode, message } as unknown as NuxtError
}

async function mountError(statusCode: number, message?: string) {
  const wrapper = await mountSuspended(ErrorPage, {
    props: { error: errorFor(statusCode, message) }
  })
  mounted.push(wrapper)
  return wrapper
}

describe('error page — 404', () => {
  it('shows 404 NOT FOUND, the GAME OVER line and the safe message', async () => {
    const wrapper = await mountError(404, 'Page not found')

    expect(wrapper.find('[data-error-code]').text()).toBe('404')
    expect(wrapper.find('[data-error-label]').text()).toBe('NOT FOUND')
    expect(wrapper.find('[data-error-kicker]').text()).toContain('ERROR 404')
    expect(wrapper.find('[data-error-gameover]').text()).toBe('GAME OVER')
    expect(wrapper.find('[data-error-message]').text()).toContain('NOT IN THE CARTRIDGE')
    expect(wrapper.find('[data-error-page]').classes()).toContain('gg-error--missing')
    expect(wrapper.find('[data-error-page]').classes()).toContain('gg-scanlines')
  })

  it('shows the failed URL from useRoute().fullPath', async () => {
    routeState.fullPath = '/some/deep/missing?x=1'
    const wrapper = await mountError(404)

    expect(wrapper.find('[data-error-path]').text()).toContain('/some/deep/missing?x=1')
  })

  it('offers a PRESS START button and a GO HOME link to "/"', async () => {
    const wrapper = await mountError(404)

    expect(wrapper.find('[data-error-start]').text()).toBe('PRESS START')
    const home = wrapper.find('[data-error-home]')
    expect(home.text()).toBe('GO HOME')
    expect(home.attributes('href')).toBe('/')
  })
})

describe('error page — 500', () => {
  it('shows 500 SERVER ERROR with its own message and accent', async () => {
    const wrapper = await mountError(500, 'Internal server error')

    expect(wrapper.find('[data-error-code]').text()).toBe('500')
    expect(wrapper.find('[data-error-label]').text()).toBe('SERVER ERROR')
    expect(wrapper.find('[data-error-kicker]').text()).toContain('ERROR 500')
    expect(wrapper.find('[data-error-message]').text()).toContain('CARTRIDGE JAMMED')
    expect(wrapper.find('[data-error-message]').text()).not.toContain('NOT IN THE CARTRIDGE')
    expect(wrapper.find('[data-error-page]').classes()).toContain('gg-error--server')
  })

  it('bounds a missing statusCode to 500', async () => {
    const wrapper = await mountError(undefined as unknown as number)

    expect(wrapper.find('[data-error-code]').text()).toBe('500')
  })
})

describe('error page — pixel skull sprite', () => {
  it('draws a 16x12 crisp bitmap with accent eye cells', async () => {
    const wrapper = await mountError(404)
    const sprite = wrapper.find('[data-error-sprite]')

    expect(sprite.exists()).toBe(true)
    expect(sprite.attributes('viewBox')).toBe('0 0 16 12')
    expect(sprite.attributes('shape-rendering')).toBe('crispEdges')

    const rects = sprite.findAll('rect')
    expect(rects.length).toBeGreaterThan(40)
    for (const rect of rects) {
      expect(rect.attributes('width')).toBe('1')
      expect(rect.attributes('height')).toBe('1')
    }

    expect(sprite.findAll('.gg-skull__px--eye').length).toBeGreaterThan(0)
    expect(sprite.findAll('.gg-skull__px--outline').length).toBeGreaterThan(0)
    expect(sprite.findAll('.gg-skull__px--body').length).toBeGreaterThan(0)
  })
})

describe('error page — recovery goes through clearError', () => {
  it('PRESS START calls clearError({ redirect: "/" })', async () => {
    const wrapper = await mountError(404)

    await wrapper.find('[data-error-start]').trigger('click')

    expect(clearErrorMock).toHaveBeenCalledTimes(1)
    expect(clearErrorMock).toHaveBeenCalledWith({ redirect: '/' })
  })

  it('GO HOME click calls clearError({ redirect: "/" }) instead of a hard navigation', async () => {
    const wrapper = await mountError(500)

    await wrapper.find('[data-error-home]').trigger('click')

    expect(clearErrorMock).toHaveBeenCalledTimes(1)
    expect(clearErrorMock).toHaveBeenCalledWith({ redirect: '/' })
  })
})
