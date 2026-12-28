// @vitest-environment nuxt
/**
 * Auth UI + composable tests (Nuxt test environment):
 *   - /login and /register render their fields and do client-side validation
 *     before touching the network.
 *   - useAuth() wires login / register / refresh / uploadAvatar / logout to
 *     the /api/auth/* routes and updates currentUser.
 *
 * `$fetch` is mocked via `mockNuxtImport` so no PocketBase server is needed.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { mountSuspended, mockNuxtImport } from '@nuxt/test-utils/runtime'
import LoginPage from '../../app/pages/login.vue'
import RegisterPage from '../../app/pages/register.vue'

const { fetchMock } = vi.hoisted(() => ({ fetchMock: vi.fn() }))
mockNuxtImport('$fetch', () => fetchMock)

const mounted: Array<{ unmount: () => void }> = []

afterEach(() => {
  while (mounted.length) mounted.pop()!.unmount()
  document.cookie = 'pb_auth=; path=/; max-age=0'
})

beforeEach(() => {
  fetchMock.mockReset()
  useState<unknown>('gg-auth-user').value = null
})

async function fillInput(wrapper: Awaited<ReturnType<typeof mountSuspended>>, selector: string, value: string) {
  const input = wrapper.find(selector)
  expect(input.exists(), `input ${selector} not found`).toBe(true)
  await input.setValue(value)
  await nextTick()
}

const user = {
  id: 'user1',
  email: 'player@example.com',
  name: 'Player One',
  avatar: '',
  avatarUrl: '',
  verified: false
}

describe('/login page', () => {
  it('renders email + password fields and refuses an empty submit locally', async () => {
    const wrapper = await mountSuspended(LoginPage)
    mounted.push(wrapper)

    expect(wrapper.find('[data-login-form]').exists()).toBe(true)
    expect(wrapper.find('[data-login-email]').exists()).toBe(true)
    expect(wrapper.find('[data-login-password]').exists()).toBe(true)
    expect(wrapper.find('[data-login-email]').attributes('type')).toBe('email')
    expect(wrapper.find('[data-login-password]').attributes('type')).toBe('password')
    expect(wrapper.find('[data-register-link]').exists()).toBe(true)

    await wrapper.find('[data-login-form]').trigger('submit')
    await nextTick()

    expect(wrapper.find('[data-auth-error]').text()).toContain('Enter your email and password.')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('shows the server message when sign-in fails', async () => {
    fetchMock.mockRejectedValueOnce({ statusCode: 401, data: { message: 'Invalid email or password.' } })

    const wrapper = await mountSuspended(LoginPage)
    mounted.push(wrapper)

    await fillInput(wrapper, '[data-login-email]', 'player@example.com')
    await fillInput(wrapper, '[data-login-password]', 'wrong-password')
    await wrapper.find('[data-login-form]').trigger('submit')
    await vi.waitFor(() => {
      expect(wrapper.find('[data-auth-error]').exists()).toBe(true)
    })

    expect(fetchMock).toHaveBeenCalledWith('/api/auth/login', {
      method: 'POST',
      body: { email: 'player@example.com', password: 'wrong-password' }
    })
    expect(wrapper.find('[data-auth-error]').text()).toContain('Invalid email or password.')
  })

  it('links to /forgot-password and flips the password field type with the eye toggle', async () => {
    const wrapper = await mountSuspended(LoginPage)
    mounted.push(wrapper)

    expect(wrapper.find('[data-forgot-link]').exists()).toBe(true)

    const field = () => wrapper.find('[data-login-password]')
    const toggle = wrapper.find('[data-password-toggle]')
    expect(field().attributes('type')).toBe('password')

    await toggle.trigger('click')
    expect(field().attributes('type')).toBe('text')

    await toggle.trigger('click')
    expect(field().attributes('type')).toBe('password')
  })
})

describe('/register page', () => {
  it('renders name, email, password + confirm and validates locally', async () => {
    const wrapper = await mountSuspended(RegisterPage)
    mounted.push(wrapper)

    expect(wrapper.find('[data-register-form]').exists()).toBe(true)
    for (const selector of ['[data-register-name]', '[data-register-email]', '[data-register-password]', '[data-register-confirm]']) {
      expect(wrapper.find(selector).exists(), `${selector} missing`).toBe(true)
    }
    expect(wrapper.find('[data-register-password]').attributes('type')).toBe('password')

    // Missing name
    await wrapper.find('[data-register-form]').trigger('submit')
    await nextTick()
    expect(wrapper.find('[data-auth-error]').text()).toContain('Enter your name.')

    // Short password
    await fillInput(wrapper, '[data-register-name]', 'Player One')
    await fillInput(wrapper, '[data-register-email]', 'player@example.com')
    await fillInput(wrapper, '[data-register-password]', 'short')
    await fillInput(wrapper, '[data-register-confirm]', 'short')
    await wrapper.find('[data-register-form]').trigger('submit')
    await nextTick()
    expect(wrapper.find('[data-auth-error]').text()).toContain('at least 8 characters')

    // Eight chars but missing the symbol requirement (strength helper policy)
    await fillInput(wrapper, '[data-register-password]', 'Longenough1')
    await fillInput(wrapper, '[data-register-confirm]', 'Longenough1')
    await wrapper.find('[data-register-form]').trigger('submit')
    await nextTick()
    expect(wrapper.find('[data-auth-error]').text()).toContain('symbol')

    // Mismatched confirm
    await fillInput(wrapper, '[data-register-password]', 'Longenough1!')
    await fillInput(wrapper, '[data-register-confirm]', 'Longenough2!')
    await wrapper.find('[data-register-form]').trigger('submit')
    await nextTick()
    expect(wrapper.find('[data-auth-error]').text()).toContain('Passwords do not match.')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('renders the strength helper and a show/hide toggle for the password fields', async () => {
    const wrapper = await mountSuspended(RegisterPage)
    mounted.push(wrapper)

    expect(wrapper.find('[data-pw-helper]').exists()).toBe(true)
    expect(wrapper.findAll('[data-pw-req]')).toHaveLength(6)

    const toggles = wrapper.findAll('[data-password-toggle]')
    expect(toggles).toHaveLength(2)

    await toggles[0]!.trigger('click')
    expect(wrapper.find('[data-register-password]').attributes('type')).toBe('text')
    expect(wrapper.find('[data-register-confirm]').attributes('type')).toBe('password')

    await toggles[1]!.trigger('click')
    expect(wrapper.find('[data-register-confirm]').attributes('type')).toBe('text')
  })

  it('shows the server message when registration fails (duplicate email)', async () => {
    fetchMock.mockRejectedValueOnce({ statusCode: 409, data: { message: 'An account with that email already exists.' } })

    const wrapper = await mountSuspended(RegisterPage)
    mounted.push(wrapper)

    await fillInput(wrapper, '[data-register-name]', 'Player One')
    await fillInput(wrapper, '[data-register-email]', 'taken@example.com')
    await fillInput(wrapper, '[data-register-password]', 'Longenough1!')
    await fillInput(wrapper, '[data-register-confirm]', 'Longenough1!')
    await wrapper.find('[data-register-form]').trigger('submit')
    await vi.waitFor(() => {
      expect(wrapper.find('[data-auth-error]').exists()).toBe(true)
    })

    expect(fetchMock).toHaveBeenCalledWith('/api/auth/register', {
      method: 'POST',
      body: {
        email: 'taken@example.com',
        password: 'Longenough1!',
        passwordConfirm: 'Longenough1!',
        name: 'Player One'
      }
    })
    expect(wrapper.find('[data-auth-error]').text()).toContain('already exists')
  })
})

describe('useAuth()', () => {
  /** Mounts a tiny component so useAuth() runs inside a Nuxt app context. */
  async function mountAuthHarness() {
    const { defineComponent, h } = await import('vue')
    let auth: ReturnType<typeof useAuth> | null = null
    const Harness = defineComponent({
      setup() {
        auth = useAuth()
        return () => h('div')
      }
    })
    const wrapper = await mountSuspended(Harness)
    mounted.push(wrapper)
    if (!auth) throw new Error('useAuth did not initialise')
    return auth as ReturnType<typeof useAuth>
  }

  it('login POSTs credentials and sets currentUser', async () => {
    fetchMock.mockResolvedValueOnce({ user })

    const auth = await mountAuthHarness()
    const result = await auth.login('player@example.com', 'secret123')

    expect(result).toEqual(user)
    expect(auth.currentUser.value).toEqual(user)
    expect(auth.isSignedIn.value).toBe(true)
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/login', {
      method: 'POST',
      body: { email: 'player@example.com', password: 'secret123' }
    })
  })

  it('register POSTs name + email + password (passwordConfirm defaults to password)', async () => {
    fetchMock.mockResolvedValueOnce({ user })

    const auth = await mountAuthHarness()
    await auth.register({ name: 'Player One', email: 'player@example.com', password: 'secret123' })

    expect(auth.currentUser.value).toEqual(user)
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/register', {
      method: 'POST',
      body: {
        email: 'player@example.com',
        password: 'secret123',
        passwordConfirm: 'secret123',
        name: 'Player One'
      }
    })
  })

  it('refresh 401 clears the user and resolves null', async () => {
    fetchMock.mockRejectedValueOnce({ statusCode: 401 })

    const auth = await mountAuthHarness()
    await expect(auth.refresh()).resolves.toBeNull()
    expect(auth.currentUser.value).toBeNull()
  })

  it('refresh returns the user on a valid session', async () => {
    fetchMock.mockResolvedValueOnce({ user })

    const auth = await mountAuthHarness()
    await expect(auth.refresh()).resolves.toEqual(user)
    expect(auth.currentUser.value).toEqual(user)
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/me')
  })

  it('uploadAvatar POSTs multipart FormData with the file', async () => {
    const updated = { ...user, avatar: 'a.png', avatarUrl: 'http://pb.local/api/files/pbc_users/user1/a.png' }
    fetchMock.mockResolvedValueOnce({ user: updated })

    const auth = await mountAuthHarness()
    const file = new File([new Uint8Array([137, 80, 78, 71])], 'me.png', { type: 'image/png' })
    const result = await auth.uploadAvatar(file)

    expect(result).toEqual(updated)
    expect(auth.currentUser.value).toEqual(updated)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, options] = fetchMock.mock.calls[0]!
    expect(url).toBe('/api/auth/avatar')
    expect(options.method).toBe('POST')
    expect(options.body).toBeInstanceOf(FormData)
    const posted = options.body.get('avatar') as File
    expect(posted.name).toBe('me.png')
    expect(posted.type).toBe('image/png')
  })

  it('logout clears the local session even when the API call fails', async () => {
    fetchMock.mockResolvedValueOnce({ user })
    const auth = await mountAuthHarness()
    await auth.login('player@example.com', 'secret123')
    expect(auth.currentUser.value).toEqual(user)

    fetchMock.mockRejectedValueOnce(new Error('offline'))
    await auth.logout()
    expect(auth.currentUser.value).toBeNull()
    expect(auth.isSignedIn.value).toBe(false)
    expect(fetchMock).toHaveBeenLastCalledWith('/api/auth/logout', { method: 'POST' })
  })

  it('forgotPassword POSTs the email and resolves the server message', async () => {
    const message = 'If the email matches an active account, a password reset link has been sent.'
    fetchMock.mockResolvedValueOnce({ success: true, message })

    const auth = await mountAuthHarness()
    await expect(auth.forgotPassword('player@example.com')).resolves.toEqual({ success: true, message })
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/forgot-password', {
      method: 'POST',
      body: { email: 'player@example.com' }
    })
  })

  it('resetPassword POSTs token + password (passwordConfirm defaults to password) and clears the user', async () => {
    fetchMock.mockResolvedValueOnce({ user })
    const auth = await mountAuthHarness()
    await auth.login('player@example.com', 'secret123')
    expect(auth.currentUser.value).toEqual(user)

    fetchMock.mockResolvedValueOnce({ success: true, message: 'Password updated.' })
    await expect(auth.resetPassword({ token: 'tok123', password: 'NewPass1!' })).resolves.toEqual({ success: true, message: 'Password updated.' })
    expect(fetchMock).toHaveBeenLastCalledWith('/api/auth/reset-password', {
      method: 'POST',
      body: { token: 'tok123', password: 'NewPass1!', passwordConfirm: 'NewPass1!' }
    })
    expect(auth.currentUser.value).toBeNull()
    expect(auth.isSignedIn.value).toBe(false)
  })
})
