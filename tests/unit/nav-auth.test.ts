// @vitest-environment nuxt
/**
 * Auth-aware NavBar (kanban t_0673d4ac@deckless-games):
 *   - signed out: LOGIN link only (no ACCOUNT / SIGN OUT);
 *   - signed in: ACCOUNT link to /account + SIGN OUT button;
 *   - brand always links home;
 *   - SIGN OUT calls useAuth().logout() and redirects to /.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { mountSuspended, mockNuxtImport } from '@nuxt/test-utils/runtime'
import NavBar from '../../layers/core/app/components/NavBar.vue'

const { fetchMock, navigateMock } = vi.hoisted(() => ({
  fetchMock: vi.fn(),
  navigateMock: vi.fn()
}))
mockNuxtImport('$fetch', () => fetchMock)
mockNuxtImport('navigateTo', () => navigateMock)

const user = {
  id: 'user1',
  email: 'player@example.com',
  name: 'Player One',
  avatar: '',
  role: 'player',
  verified: false
}

const mounted: Array<{ unmount: () => void }> = []

async function mountNav() {
  const wrapper = await mountSuspended(NavBar)
  mounted.push(wrapper)
  return wrapper
}

afterEach(() => {
  while (mounted.length) mounted.pop()!.unmount()
  document.cookie = 'pb_auth=; path=/; max-age=0'
})

beforeEach(() => {
  fetchMock.mockReset()
  navigateMock.mockReset()
  useState<unknown>('gg-auth-user').value = null
})

describe('NavBar — signed out', () => {
  it('shows LOGIN (to /login) and hides ACCOUNT / SIGN OUT', async () => {
    const wrapper = await mountNav()

    const login = wrapper.find('[data-nav-login]')
    expect(login.exists()).toBe(true)
    expect(login.attributes('href')).toBe('/login')
    expect(login.text()).toContain('LOGIN')

    expect(wrapper.find('[data-nav-account]').exists()).toBe(false)
    expect(wrapper.find('[data-nav-signout]').exists()).toBe(false)
  })

  it('keeps the brand link pointing home (glasses logo) and shows the MENU button', async () => {
    const wrapper = await mountNav()

    const home = wrapper.find('a[href="/"]')
    expect(home.exists()).toBe(true)
    expect(home.attributes('aria-label')).toBe('Deckless Card Bored Games home')
    expect(home.find('[data-pixel-glasses]').exists()).toBe(true)

    const menu = wrapper.find('[data-nav-menu]')
    expect(menu.exists()).toBe(true)
    expect(menu.text()).toContain('MENU')
  })

  it('the strapline is NOT in the nav bar', async () => {
    const wrapper = await mountNav()

    expect(wrapper.text()).not.toContain("Can't see? No deck? No problem!")
  })

  it('MENU opens the Nuxt UI drawer with nav links + LOGIN when signed out', async () => {
    const wrapper = await mountNav()

    await wrapper.find('[data-nav-menu]').trigger('click')
    await nextTick()

    await vi.waitFor(() => {
      expect(document.querySelector('[data-drawer-home]')).not.toBeNull()
    })

    expect(document.querySelector('[data-drawer-home]')?.getAttribute('href')).toBe('/')
    expect(document.querySelector('[data-drawer-play]')?.getAttribute('href')).toBe('/game/clever-decks')
    expect(document.querySelector('[data-drawer-login]')?.getAttribute('href')).toBe('/login')
    expect(document.querySelector('[data-drawer-account]')).toBeNull()
    expect(document.querySelector('[data-drawer-signout]')).toBeNull()
  })
})

describe('NavBar — signed in', () => {
  beforeEach(() => {
    useState<unknown>('gg-auth-user').value = user
  })

  it('shows ACCOUNT (to /account) + SIGN OUT and hides LOGIN', async () => {
    const wrapper = await mountNav()

    const account = wrapper.find('[data-nav-account]')
    expect(account.exists()).toBe(true)
    expect(account.attributes('href')).toBe('/account')
    expect(account.text()).toContain('ACCOUNT')

    const signout = wrapper.find('[data-nav-signout]')
    expect(signout.exists()).toBe(true)
    expect(signout.element.tagName).toBe('BUTTON')
    expect(signout.text()).toContain('SIGN OUT')

    expect(wrapper.find('[data-nav-login]').exists()).toBe(false)
    expect(wrapper.find('a[href="/"]').attributes('aria-label')).toBe('Deckless Card Bored Games home')
  })

  it('SIGN OUT calls logout() and redirects to /', async () => {
    fetchMock.mockResolvedValueOnce(undefined)
    const wrapper = await mountNav()

    await wrapper.find('[data-nav-signout]').trigger('click')
    await vi.waitFor(() => {
      expect(navigateMock).toHaveBeenCalledWith('/')
    })

    expect(fetchMock).toHaveBeenCalledWith('/api/auth/logout', { method: 'POST' })
    expect(useState<unknown>('gg-auth-user').value).toBeNull()

    await nextTick()
    expect(wrapper.find('[data-nav-login]').exists()).toBe(true)
    expect(wrapper.find('[data-nav-signout]').exists()).toBe(false)
  })

  it('SIGN OUT still redirects when the logout API call fails', async () => {
    fetchMock.mockRejectedValueOnce(new Error('offline'))
    const wrapper = await mountNav()

    await wrapper.find('[data-nav-signout]').trigger('click')
    await vi.waitFor(() => {
      expect(navigateMock).toHaveBeenCalledWith('/')
    })

    expect(useState<unknown>('gg-auth-user').value).toBeNull()
  })

  it('MENU drawer carries ACCOUNT + SIGN OUT and no LOGIN', async () => {
    const wrapper = await mountNav()

    await wrapper.find('[data-nav-menu]').trigger('click')
    await nextTick()

    await vi.waitFor(() => {
      expect(document.querySelector('[data-drawer-account]')).not.toBeNull()
    })

    expect(document.querySelector('[data-drawer-account]')?.getAttribute('href')).toBe('/account')
    const signout = document.querySelector<HTMLButtonElement>('[data-drawer-signout]')
    expect(signout).not.toBeNull()
    expect(signout!.tagName).toBe('BUTTON')
    expect(document.querySelector('[data-drawer-login]')).toBeNull()
  })
})