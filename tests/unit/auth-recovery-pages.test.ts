// @vitest-environment nuxt
/**
 * Auth UX tests (Nuxt test environment):
 *   - PasswordInput show/hide toggle flips the field type password <-> text.
 *   - SharedPasswordHelper shows the strength meter, the six requirements and
 *     suggests a strong password.
 *   - /forgot-password posts the email and shows the generic success screen.
 *   - /reset-password reads ?token=, validates the new password and posts it
 *     to /api/auth/reset-password, then signs the session out.
 *
 * `$fetch` is mocked via `mockNuxtImport` so no PocketBase server is needed.
 * `useRoute` is mocked so the reset-token query is controllable.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, reactive } from 'vue'
import { mountSuspended, mockNuxtImport } from '@nuxt/test-utils/runtime'
import SharedPasswordHelper from '../../app/components/SharedPasswordHelper.vue'
import ForgotPasswordPage from '../../app/pages/forgot-password.vue'
import ResetPasswordPage from '../../app/pages/reset-password.vue'
import LoginPage from '../../app/pages/login.vue'
import { usePasswordStrength } from '../../app/composables/usePasswordStrength'

const { fetchMock, navigateMock, routeState } = vi.hoisted(() => ({
  fetchMock: vi.fn(),
  navigateMock: vi.fn(),
  routeState: { query: {} as Record<string, string> }
}))

mockNuxtImport('$fetch', () => fetchMock)
mockNuxtImport('navigateTo', () => navigateMock)

// Reactive-ish route stub: the reset page reads `route.query.token`.
const routeReactive = reactive(routeState)
mockNuxtImport('useRoute', () => () => routeReactive)

const mounted: Array<{ unmount: () => void }> = []

afterEach(() => {
  while (mounted.length) mounted.pop()!.unmount()
  document.cookie = 'pb_auth=; path=/; max-age=0'
})

beforeEach(() => {
  fetchMock.mockReset()
  navigateMock.mockReset()
  routeState.query = {}
  useState<unknown>('gg-auth-user').value = null
})

async function fill(wrapper: Awaited<ReturnType<typeof mountSuspended>>, selector: string, value: string) {
  const input = wrapper.find(selector)
  expect(input.exists(), `input ${selector} not found`).toBe(true)
  await input.setValue(value)
  await nextTick()
}

describe('PasswordInput toggle', () => {
  it('flips the login password field between password and text', async () => {
    const wrapper = await mountSuspended(LoginPage)
    mounted.push(wrapper)

    const field = () => wrapper.find('[data-login-password]')
    const toggle = () => wrapper.find('[data-password-toggle]')

    expect(field().attributes('type')).toBe('password')
    expect(toggle().attributes('aria-pressed')).toBe('false')

    await toggle().trigger('click')
    expect(field().attributes('type')).toBe('text')
    expect(toggle().attributes('aria-pressed')).toBe('true')
    expect(toggle().attributes('aria-label')).toBe('Hide password')

    await toggle().trigger('click')
    expect(field().attributes('type')).toBe('password')
  })

  it('login page links to /forgot-password', async () => {
    const wrapper = await mountSuspended(LoginPage)
    mounted.push(wrapper)
    expect(wrapper.find('[data-forgot-link]').exists()).toBe(true)
  })
})

describe('SharedPasswordHelper', () => {
  it('shows the strength label, all six requirements and their met state', async () => {
    const wrapper = await mountSuspended(SharedPasswordHelper, { props: { modelValue: 'abc' } })
    mounted.push(wrapper)

    expect(wrapper.find('[data-pw-helper]').exists()).toBe(true)
    expect(wrapper.find('[data-pw-label]').text()).toBe('WEAK')
    expect(wrapper.findAll('[data-pw-req]')).toHaveLength(6)
    expect(wrapper.find('[data-pw-req="length"]').attributes('data-met')).toBe('false')
    expect(wrapper.find('[data-pw-req="lowercase"]').attributes('data-met')).toBe('true')
  })

  it('shows STRONG when every requirement is met', async () => {
    const wrapper = await mountSuspended(SharedPasswordHelper, { props: { modelValue: 'Abcdefg1!' } })
    mounted.push(wrapper)
    expect(wrapper.find('[data-pw-label]').text()).toBe('STRONG')
    expect(wrapper.findAll('[data-pw-req][data-met="true"]')).toHaveLength(6)
  })

  it('suggest emits a password that satisfies every requirement', async () => {
    const updates: string[] = []
    const wrapper = await mountSuspended(SharedPasswordHelper, {
      props: { modelValue: 'hello', 'onUpdate:modelValue': (value: string) => updates.push(value) }
    })
    mounted.push(wrapper)

    await wrapper.find('[data-pw-suggest]').trigger('click')
    expect(updates).toHaveLength(1)
    expect(usePasswordStrength().getScore(updates[0]!)).toBe(6)
  })
})

describe('/forgot-password page', () => {
  it('renders the email field and refuses an empty submit locally', async () => {
    const wrapper = await mountSuspended(ForgotPasswordPage)
    mounted.push(wrapper)

    expect(wrapper.find('[data-forgot-form]').exists()).toBe(true)
    expect(wrapper.find('[data-forgot-email]').exists()).toBe(true)
    expect(wrapper.find('[data-forgot-email]').attributes('type')).toBe('email')

    await wrapper.find('[data-forgot-form]').trigger('submit')
    await nextTick()
    expect(wrapper.find('[data-auth-error]').text()).toContain('Enter your email address.')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('posts the email and shows the success screen with the server message', async () => {
    const message = 'If the email matches an active account, a password reset link has been sent.'
    fetchMock.mockResolvedValueOnce({ success: true, message })

    const wrapper = await mountSuspended(ForgotPasswordPage)
    mounted.push(wrapper)

    await fill(wrapper, '[data-forgot-email]', 'player@example.com')
    await wrapper.find('[data-forgot-form]').trigger('submit')
    await vi.waitFor(() => {
      expect(wrapper.find('[data-forgot-sent]').exists()).toBe(true)
    })

    expect(fetchMock).toHaveBeenCalledWith('/api/auth/forgot-password', {
      method: 'POST',
      body: { email: 'player@example.com' }
    })
    expect(wrapper.find('[data-forgot-message]').text()).toContain('password reset link')
  })

  it('shows the server message on failure', async () => {
    fetchMock.mockRejectedValueOnce({ statusCode: 400, data: { message: 'Enter a valid email address.' } })

    const wrapper = await mountSuspended(ForgotPasswordPage)
    mounted.push(wrapper)

    await fill(wrapper, '[data-forgot-email]', 'nope@example.com')
    await wrapper.find('[data-forgot-form]').trigger('submit')
    await vi.waitFor(() => {
      expect(wrapper.find('[data-auth-error]').text()).toContain('Enter a valid email address.')
    })
  })
})

describe('/reset-password page', () => {
  it('shows the invalid-link screen when the token is missing', async () => {
    const wrapper = await mountSuspended(ResetPasswordPage)
    mounted.push(wrapper)

    expect(wrapper.find('[data-reset-invalid]').exists()).toBe(true)
    expect(wrapper.find('[data-reset-form]').exists()).toBe(false)
  })

  it('renders the new-password fields, helper and toggle when a token is present', async () => {
    routeState.query = { token: 'tok123' }
    const wrapper = await mountSuspended(ResetPasswordPage)
    mounted.push(wrapper)

    expect(wrapper.find('[data-reset-form]').exists()).toBe(true)
    expect(wrapper.find('[data-reset-password]').attributes('type')).toBe('password')
    expect(wrapper.find('[data-pw-helper]').exists()).toBe(true)

    await wrapper.find('[data-password-toggle]').trigger('click')
    expect(wrapper.find('[data-reset-password]').attributes('type')).toBe('text')
  })

  it('validates password strength and confirmation before calling the API', async () => {
    routeState.query = { token: 'tok123' }
    const wrapper = await mountSuspended(ResetPasswordPage)
    mounted.push(wrapper)

    await fill(wrapper, '[data-reset-password]', 'short')
    await fill(wrapper, '[data-reset-confirm]', 'short')
    await wrapper.find('[data-reset-form]').trigger('submit')
    await nextTick()
    expect(wrapper.find('[data-auth-error]').text()).toContain('at least 8 characters')

    await fill(wrapper, '[data-reset-password]', 'Longenough1!')
    await fill(wrapper, '[data-reset-confirm]', 'Longenough2!')
    await wrapper.find('[data-reset-form]').trigger('submit')
    await nextTick()
    expect(wrapper.find('[data-auth-error]').text()).toContain('Passwords do not match.')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('posts the token + new password, logs out and lands on /login?reset=1', async () => {
    routeState.query = { token: 'tok123' }
    fetchMock
      .mockResolvedValueOnce({ success: true, message: 'Password updated.' }) // /api/auth/reset-password
      .mockResolvedValueOnce({ success: true }) // /api/auth/logout

    const wrapper = await mountSuspended(ResetPasswordPage)
    mounted.push(wrapper)

    await fill(wrapper, '[data-reset-password]', 'Longenough1!')
    await fill(wrapper, '[data-reset-confirm]', 'Longenough1!')
    await wrapper.find('[data-reset-form]').trigger('submit')

    await vi.waitFor(() => {
      expect(navigateMock).toHaveBeenCalled()
    })

    expect(fetchMock).toHaveBeenCalledWith('/api/auth/reset-password', {
      method: 'POST',
      body: { token: 'tok123', password: 'Longenough1!', passwordConfirm: 'Longenough1!' }
    })
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/logout', { method: 'POST' })
    expect(navigateMock).toHaveBeenCalledWith({ path: '/login', query: { reset: '1' } })
  })

  it('shows the server message when the reset is refused', async () => {
    routeState.query = { token: 'tok123' }
    fetchMock.mockRejectedValueOnce({ statusCode: 400, data: { message: 'This reset link is invalid or has expired. Request a new one.' } })

    const wrapper = await mountSuspended(ResetPasswordPage)
    mounted.push(wrapper)

    await fill(wrapper, '[data-reset-password]', 'Longenough1!')
    await fill(wrapper, '[data-reset-confirm]', 'Longenough1!')
    await wrapper.find('[data-reset-form]').trigger('submit')
    await vi.waitFor(() => {
      expect(wrapper.find('[data-auth-error]').text()).toContain('invalid or has expired')
    })
  })
})
