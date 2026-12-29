// @vitest-environment nuxt
/**
 * Pixel avatar UI (kanban t_ab545d3b@deckless-games):
 *   - PixelAvatar paints the catalogue data as crisp SVG bars and renders
 *     nothing for unknown ids;
 *   - AvatarPicker lists the 6 characters, highlights the selection and emits
 *     the chosen id;
 *   - the /account page replaces the photo upload with the picker: clicking a
 *     tile previews it, SAVE AVATAR POSTs the id to /api/auth/avatar and the
 *     nav bar shows the saved avatar as a header preview.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { mountSuspended, mockNuxtImport } from '@nuxt/test-utils/runtime'
import PixelAvatar from '../../layers/core/app/components/PixelAvatar.vue'
import NavBar from '../../layers/core/app/components/NavBar.vue'
import AvatarPicker from '../../app/components/AvatarPicker.vue'
import AccountPage from '../../app/pages/account.vue'
import { PIXEL_AVATARS, PIXEL_AVATAR_IDS } from '../../layers/core/app/utils/pixel-avatars'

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

async function mount(component: unknown) {
  const wrapper = await mountSuspended(component as never)
  mounted.push(wrapper)
  return wrapper
}

function setUser(value: unknown) {
  useState<unknown>('gg-auth-user').value = value
}

afterEach(() => {
  while (mounted.length) mounted.pop()!.unmount()
  document.cookie = 'pb_auth=; path=/; max-age=0'
})

beforeEach(() => {
  fetchMock.mockReset()
  navigateMock.mockReset()
  setUser(null)
})

describe('PixelAvatar', () => {
  it('paints one bar per visible row of the chosen character', async () => {
    // Default id is '' → nothing rendered.
    const empty = await mount(PixelAvatar)
    expect(empty.find('svg').exists()).toBe(false)

    const monica = await mountSuspended(PixelAvatar, { props: { id: 'friends-monica' } })
    mounted.push(monica)
    const svg = monica.find('svg[data-pixel-avatar="friends-monica"]')
    expect(svg.exists()).toBe(true)
    expect(svg.attributes('shape-rendering')).toBe('crispEdges')
    // Square shape → all 8 rows visible, one rect each.
    expect(monica.findAll('rect')).toHaveLength(8)
    expect(monica.findAll('rect')[0]!.attributes('fill')).toBe('#0b0b1a')
  })

  it('is decorative (no accessible name) when the parent labels it', async () => {
    const decorative = await mountSuspended(PixelAvatar, { props: { id: 'friends-monica', decorative: true } })
    mounted.push(decorative)
    expect(decorative.find('svg').attributes('aria-hidden')).toBe('true')
    expect(decorative.find('svg').attributes('aria-label')).toBeUndefined()

    const labelled = await mountSuspended(PixelAvatar, { props: { id: 'friends-monica' } })
    mounted.push(labelled)
    expect(labelled.find('svg').attributes('aria-label')).toBe('Monica pixel avatar')
  })

  it('renders nothing for an unknown id', async () => {
    const wrapper = await mountSuspended(PixelAvatar, { props: { id: 'friends-nobody' } })
    mounted.push(wrapper)
    expect(wrapper.find('svg').exists()).toBe(false)
  })
})

describe('AvatarPicker', () => {
  it('shows every character with its display name under the avatar', async () => {
    const wrapper = await mount(AvatarPicker)

    const tiles = wrapper.findAll('[data-avatar-option]')
    expect(tiles).toHaveLength(PIXEL_AVATARS.length)
    expect(tiles.map(tile => tile.attributes('data-avatar-option'))).toEqual([...PIXEL_AVATAR_IDS])
    for (const avatar of PIXEL_AVATARS) {
      const tile = wrapper.find(`[data-avatar-option="${avatar.id}"]`)
      expect(tile.text()).toContain(avatar.name)
      expect(tile.find(`svg[data-pixel-avatar="${avatar.id}"]`).exists()).toBe(true)
    }
  })

  it('highlights the selected avatar and emits the clicked id', async () => {
    const wrapper = await mountSuspended(AvatarPicker, { props: { modelValue: 'friends-ross' } })
    mounted.push(wrapper)

    expect(wrapper.find('[data-avatar-option="friends-ross"]').attributes('data-selected')).toBe('true')
    expect(wrapper.find('[data-avatar-option="friends-ross"]').attributes('aria-pressed')).toBe('true')
    expect(wrapper.find('[data-avatar-option="friends-monica"]').attributes('data-selected')).toBe('false')

    await wrapper.find('[data-avatar-option="friends-chandler"]').trigger('click')
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual(['friends-chandler'])
  })

  it('ignores clicks while disabled', async () => {
    const wrapper = await mountSuspended(AvatarPicker, { props: { modelValue: '', disabled: true } })
    mounted.push(wrapper)

    await wrapper.find('[data-avatar-option="friends-joey"]').trigger('click')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    expect(wrapper.find('[data-avatar-option="friends-joey"]').attributes('disabled')).toBeDefined()
  })
})

describe('/account — pixel avatar picker replaces photo upload', () => {
  it('has no file input and previews the initial when no avatar is set', async () => {
    setUser(user)
    const wrapper = await mount(AccountPage)

    expect(wrapper.find('input[type="file"]').exists()).toBe(false)
    expect(wrapper.find('[data-avatar-picker]').exists()).toBe(true)
    expect(wrapper.findAll('[data-avatar-option]')).toHaveLength(PIXEL_AVATARS.length)
    expect(wrapper.find('[data-account-avatar-pixel]').exists()).toBe(false)
    expect(wrapper.find('[data-account-avatar]').text()).toContain('PL')
    expect(wrapper.find('[data-avatar-save]').attributes('disabled')).toBeDefined()
  })

  it('previews the clicked avatar, saves it to the user record and reports success', async () => {
    setUser(user)
    const updated = { ...user, avatar: 'friends-monica' }
    fetchMock.mockResolvedValueOnce({ user: updated })

    const wrapper = await mount(AccountPage)

    await wrapper.find('[data-avatar-option="friends-monica"]').trigger('click')
    await nextTick()

    // Header preview follows the pending selection before saving.
    expect(wrapper.find('[data-account-avatar-pixel]').attributes('data-account-avatar-pixel')).toBe('friends-monica')
    expect(wrapper.find('[data-avatar-option="friends-monica"]').attributes('data-selected')).toBe('true')

    const save = wrapper.find('[data-avatar-save]')
    expect(save.attributes('disabled')).toBeUndefined()
    await save.trigger('click')

    await vi.waitFor(() => {
      expect(wrapper.find('[data-avatar-success]').exists()).toBe(true)
    })
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/avatar', {
      method: 'POST',
      body: { avatar: 'friends-monica' }
    })
    expect(wrapper.find('[data-avatar-success]').text()).toContain('Avatar saved.')
    expect(useState<{ avatar: string } | null>('gg-auth-user').value?.avatar).toBe('friends-monica')
  })

  it('shows the server message when the save fails', async () => {
    setUser(user)
    fetchMock.mockRejectedValueOnce({ statusCode: 400, data: { message: 'Pick one of the pixel avatars.' } })

    const wrapper = await mount(AccountPage)
    await wrapper.find('[data-avatar-option="friends-rachel"]').trigger('click')
    await nextTick()
    await wrapper.find('[data-avatar-save]').trigger('click')

    await vi.waitFor(() => {
      expect(wrapper.find('[data-avatar-error]').exists()).toBe(true)
    })
    expect(wrapper.find('[data-avatar-error]').text()).toContain('Pick one of the pixel avatars.')
    expect(useState<{ avatar: string } | null>('gg-auth-user').value?.avatar).toBe('')
  })

  it('renders the saved avatar in the account header and the nav bar preview', async () => {
    setUser({ ...user, avatar: 'friends-phoebe' })
    const account = await mount(AccountPage)
    expect(account.find('[data-account-avatar-pixel]').attributes('data-account-avatar-pixel')).toBe('friends-phoebe')
    expect(account.find('[data-avatar-option="friends-phoebe"]').attributes('data-selected')).toBe('true')
    // Nothing to save until the player picks a different character.
    expect(account.find('[data-avatar-save]').attributes('disabled')).toBeDefined()

    const nav = await mount(NavBar)
    const preview = nav.find('[data-nav-account] svg[data-pixel-avatar="friends-phoebe"]')
    expect(preview.exists()).toBe(true)
    expect(nav.find('[data-nav-account]').text()).toContain('ACCOUNT')
  })

  it('the signed-out nav bar has no avatar preview', async () => {
    const nav = await mount(NavBar)
    expect(nav.find('[data-nav-avatar]').exists()).toBe(false)
    expect(nav.find('[data-nav-login]').exists()).toBe(true)
  })
})
