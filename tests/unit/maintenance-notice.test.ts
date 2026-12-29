// @vitest-environment nuxt
/**
 * Deploy maintenance notice (kanban:t_367087d0@deckless-games).
 *
 * box-deploy's `notice` step writes one record into PocketBase's
 * `maintenance_notices` collection before every swap. The app polls that
 * collection and shows the record as a countdown banner.
 *
 * Covered here (pure helpers + the real <MaintenanceNoticeBanner />):
 *   - record parsing / countdown copy / freshness maths;
 *   - poll URL + query (newest record first);
 *   - a fresh notice renders the message with a live "Restarting in m:ss"
 *     countdown, flips to "restarting now" at zero and auto-dismisses after
 *     the deploy window;
 *   - a stale (old deploy's) record is never shown;
 *   - a new record picked up by a later poll appears, and a newer one
 *     supersedes the one on screen;
 *   - OK dismisses it for good (no resurrection on later polls);
 *   - a failing poll (PocketBase mid-restart) shows nothing and retries;
 *   - unmount stops polling.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mountSuspended, mockNuxtImport } from '@nuxt/test-utils/runtime'
import MaintenanceNoticeBanner from '../../layers/core/app/components/MaintenanceNoticeBanner.vue'
import {
  MAINTENANCE_DISMISS_WINDOW_MS,
  MAINTENANCE_FALLBACK_MESSAGE,
  MAINTENANCE_MAX_AGE_MS,
  MAINTENANCE_NOTICES_COLLECTION,
  MAINTENANCE_POLL_MS,
  MAINTENANCE_RESTARTING_COPY,
  formatMaintenanceCountdown,
  isFreshMaintenanceNotice,
  maintenanceDescription,
  parseMaintenanceNotice,
  parsePocketBaseDate,
  remainingGraceSeconds
} from '../../layers/core/app/utils/maintenance-notice'
import type { MaintenanceNotice } from '../../layers/core/app/utils/maintenance-notice'

const { fetchMock } = vi.hoisted(() => ({ fetchMock: vi.fn() }))
mockNuxtImport('$fetch', () => fetchMock)

const NOW = new Date('2026-12-29T17:00:00.000Z')

/** PocketBase autodate shape: `YYYY-MM-DD HH:mm:ss.sssZ`. */
function pbDate(msAgo: number): string {
  return new Date(NOW.getTime() - msAgo).toISOString().replace('T', ' ')
}

function noticeRecord(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'n1',
    message: 'App updating: services restart in 5 minutes',
    graceSeconds: 300,
    release: 'abc1234',
    created: pbDate(15_000),
    ...overrides
  }
}

function listResponse(items: unknown[]) {
  return { page: 1, perPage: 1, totalItems: items.length, totalPages: items.length ? 1 : 0, items }
}

/** What the latest PocketBase list holds (null = collection empty). */
let latest: Record<string, unknown> | null = null
/** When true the next polls reject (PocketBase restarting). */
let failPolls = false

const mounted: Array<{ unmount: () => void }> = []

async function settle(ms = 0) {
  await vi.advanceTimersByTimeAsync(ms)
}

async function mountBanner() {
  const wrapper = await mountSuspended(MaintenanceNoticeBanner)
  mounted.push(wrapper)
  await settle()
  return wrapper
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  latest = null
  failPolls = false
  fetchMock.mockReset()
  fetchMock.mockImplementation(() => failPolls
    ? Promise.reject(new Error('PocketBase unreachable'))
    : Promise.resolve(listResponse(latest ? [latest] : [])))
})

afterEach(() => {
  while (mounted.length) mounted.pop()!.unmount()
  vi.useRealTimers()
})

function makeNotice(overrides: Partial<MaintenanceNotice> = {}): MaintenanceNotice {
  return {
    id: 'n1',
    message: 'App updating',
    graceSeconds: 300,
    release: null,
    receivedAtMs: 1_000,
    ...overrides
  }
}

describe('maintenance notice helpers', () => {
  it('formats the countdown as m:ss', () => {
    expect(formatMaintenanceCountdown(300)).toBe('5:00')
    expect(formatMaintenanceCountdown(299)).toBe('4:59')
    expect(formatMaintenanceCountdown(90)).toBe('1:30')
    expect(formatMaintenanceCountdown(59)).toBe('0:59')
    expect(formatMaintenanceCountdown(0)).toBe('0:00')
    expect(formatMaintenanceCountdown(-5)).toBe('0:00')
    expect(formatMaintenanceCountdown(3601)).toBe('60:01')
  })

  it('switches the copy to "restarting now" at zero', () => {
    expect(maintenanceDescription(300)).toBe('Restarting in 5:00')
    expect(maintenanceDescription(1)).toBe('Restarting in 0:01')
    expect(maintenanceDescription(0)).toBe(MAINTENANCE_RESTARTING_COPY)
    expect(MAINTENANCE_RESTARTING_COPY.toLowerCase()).toContain('restarting now')
  })

  it('parses a full record', () => {
    const parsed = parseMaintenanceNotice(noticeRecord(), 5_000)
    expect(parsed).toEqual({
      id: 'n1',
      message: 'App updating: services restart in 5 minutes',
      graceSeconds: 300,
      release: 'abc1234',
      receivedAtMs: 5_000
    })
  })

  it('trims the message and falls back when it is missing or blank', () => {
    expect(parseMaintenanceNotice({ message: '  Updating  ', graceSeconds: 60 }, 0).message).toBe('Updating')
    expect(parseMaintenanceNotice({ message: '   ', graceSeconds: 60 }, 0).message).toBe(MAINTENANCE_FALLBACK_MESSAGE)
    expect(parseMaintenanceNotice({ graceSeconds: 60 }, 0).message).toBe(MAINTENANCE_FALLBACK_MESSAGE)
    expect(parseMaintenanceNotice(null, 0).message).toBe(MAINTENANCE_FALLBACK_MESSAGE)
  })

  it('coerces graceSeconds and treats junk as 0', () => {
    expect(parseMaintenanceNotice({ graceSeconds: '90' }, 0).graceSeconds).toBe(90)
    expect(parseMaintenanceNotice({ graceSeconds: 300.9 }, 0).graceSeconds).toBe(300)
    expect(parseMaintenanceNotice({ graceSeconds: -10 }, 0).graceSeconds).toBe(0)
    expect(parseMaintenanceNotice({ graceSeconds: 'soon' }, 0).graceSeconds).toBe(0)
    expect(parseMaintenanceNotice({}, 0).graceSeconds).toBe(0)
  })

  it('drops a blank release and keeps an empty id as ""', () => {
    expect(parseMaintenanceNotice({ message: 'x', graceSeconds: 1, release: '  ' }, 0).release).toBeNull()
    expect(parseMaintenanceNotice({ message: 'x', graceSeconds: 1, release: ' abc1234 ' }, 0).release).toBe('abc1234')
    expect(parseMaintenanceNotice({ message: 'x', graceSeconds: 1 }, 0).id).toBe('')
  })

  it('counts the grace down from receipt and never goes negative', () => {
    const notice = makeNotice({ graceSeconds: 5, receivedAtMs: 1_000 })
    expect(remainingGraceSeconds(notice, 1_000)).toBe(5)
    expect(remainingGraceSeconds(notice, 1_999)).toBe(5)
    expect(remainingGraceSeconds(notice, 2_000)).toBe(4)
    expect(remainingGraceSeconds(notice, 5_999)).toBe(1)
    expect(remainingGraceSeconds(notice, 6_000)).toBe(0)
    expect(remainingGraceSeconds(notice, 999_000)).toBe(0)
    // clock jumped backwards — never more than the grace itself
    expect(remainingGraceSeconds(notice, 0)).toBe(5)
  })

  it('parses PocketBase autodates (space separator + Z)', () => {
    expect(parsePocketBaseDate('2026-12-29 17:00:00.000Z')).toBe(NOW.getTime())
    expect(parsePocketBaseDate('2026-12-29T17:00:00.000Z')).toBe(NOW.getTime())
    expect(parsePocketBaseDate('')).toBeNull()
    expect(parsePocketBaseDate('not a date')).toBeNull()
    expect(parsePocketBaseDate(123)).toBeNull()
  })

  it('treats a record older than the max age as stale — a fresh or undated one as fresh', () => {
    expect(isFreshMaintenanceNotice({ created: pbDate(1_000) }, NOW.getTime())).toBe(true)
    expect(isFreshMaintenanceNotice({ created: pbDate(MAINTENANCE_MAX_AGE_MS) }, NOW.getTime())).toBe(true)
    expect(isFreshMaintenanceNotice({ created: pbDate(MAINTENANCE_MAX_AGE_MS + 1_000) }, NOW.getTime())).toBe(false)
    // server clock ahead of ours is still fresh
    expect(isFreshMaintenanceNotice({ created: pbDate(-60_000) }, NOW.getTime())).toBe(true)
    // no usable timestamp: show once, the dismiss window clears it
    expect(isFreshMaintenanceNotice({}, NOW.getTime())).toBe(true)
  })
})

describe('<MaintenanceNoticeBanner /> — polling driver', () => {
  it('polls the maintenance_notices collection for the newest record and shows nothing when empty', async () => {
    const wrapper = await mountBanner()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, options] = fetchMock.mock.calls[0]!
    expect(String(url)).toMatch(new RegExp(`/api/collections/${MAINTENANCE_NOTICES_COLLECTION}/records$`))
    expect(options?.query).toEqual({ perPage: 1, sort: '-created' })
    expect(wrapper.find('[data-maintenance-notice]').exists()).toBe(false)
  })

  it('shows a fresh notice as an alert banner with message + grace countdown', async () => {
    latest = noticeRecord()
    const wrapper = await mountBanner()

    const banner = wrapper.find('[data-maintenance-notice]')
    expect(banner.exists()).toBe(true)
    expect(banner.attributes('role')).toBe('alert')
    expect(wrapper.find('[data-maintenance-message]').text()).toBe('App updating: services restart in 5 minutes')
    expect(wrapper.find('[data-maintenance-countdown]').text()).toBe('Restarting in 5:00')
  })

  it('ticks the countdown every second', async () => {
    latest = noticeRecord()
    const wrapper = await mountBanner()

    await settle(1_000)
    expect(wrapper.find('[data-maintenance-countdown]').text()).toBe('Restarting in 4:59')

    await settle(59_000)
    expect(wrapper.find('[data-maintenance-countdown]').text()).toBe('Restarting in 4:00')
  })

  it('flips to "restarting now" at zero, then auto-dismisses after the deploy window', async () => {
    latest = noticeRecord()
    const wrapper = await mountBanner()

    await settle(299_000)
    expect(wrapper.find('[data-maintenance-countdown]').text()).toBe('Restarting in 0:01')
    expect(wrapper.find('[data-maintenance-notice]').exists()).toBe(true)

    await settle(1_000)
    expect(wrapper.find('[data-maintenance-countdown]').text()).toBe(MAINTENANCE_RESTARTING_COPY)
    expect(wrapper.find('[data-maintenance-notice]').classes()).toContain('gg-maint--restarting')
    expect(wrapper.find('[data-maintenance-notice]').exists()).toBe(true)

    await settle(MAINTENANCE_DISMISS_WINDOW_MS)
    expect(wrapper.find('[data-maintenance-notice]').exists()).toBe(false)

    // later polls must not resurrect the expired notice (same record still newest)
    await settle(MAINTENANCE_POLL_MS * 3)
    expect(wrapper.find('[data-maintenance-notice]').exists()).toBe(false)
  })

  it('shows "restarting now" immediately when graceSeconds is 0 and auto-dismisses', async () => {
    latest = noticeRecord({ message: 'Restarting', graceSeconds: 0 })
    const wrapper = await mountBanner()

    expect(wrapper.find('[data-maintenance-message]').text()).toBe('Restarting')
    expect(wrapper.find('[data-maintenance-countdown]').text()).toBe(MAINTENANCE_RESTARTING_COPY)

    await settle(MAINTENANCE_DISMISS_WINDOW_MS)
    expect(wrapper.find('[data-maintenance-notice]').exists()).toBe(false)
  })

  it('never shows a stale record left over from an earlier deploy', async () => {
    latest = noticeRecord({ created: pbDate(MAINTENANCE_MAX_AGE_MS + 60_000) })
    const wrapper = await mountBanner()

    expect(wrapper.find('[data-maintenance-notice]').exists()).toBe(false)
    await settle(MAINTENANCE_POLL_MS * 2)
    expect(wrapper.find('[data-maintenance-notice]').exists()).toBe(false)
  })

  it('picks up a notice broadcast after the page loaded', async () => {
    const wrapper = await mountBanner()
    expect(wrapper.find('[data-maintenance-notice]').exists()).toBe(false)

    // box-deploy writes the notice now; the next poll finds it
    latest = noticeRecord({ id: 'n2', message: 'App updating: services restart in 1 minute', graceSeconds: 60 })
    await settle(MAINTENANCE_POLL_MS)

    expect(wrapper.find('[data-maintenance-message]').text()).toBe('App updating: services restart in 1 minute')
    expect(wrapper.find('[data-maintenance-countdown]').text()).toBe('Restarting in 1:00')
  })

  it('a newer broadcast supersedes the notice on screen', async () => {
    latest = noticeRecord()
    const wrapper = await mountBanner()
    expect(wrapper.find('[data-maintenance-countdown]').text()).toBe('Restarting in 5:00')

    await settle(10_000)
    expect(wrapper.find('[data-maintenance-countdown]').text()).toBe('Restarting in 4:50')

    latest = noticeRecord({ id: 'n2', message: 'Second update', graceSeconds: 120 })
    await settle(MAINTENANCE_POLL_MS)

    expect(wrapper.find('[data-maintenance-message]').text()).toBe('Second update')
    expect(wrapper.find('[data-maintenance-countdown]').text()).toBe('Restarting in 2:00')
  })

  it('OK dismisses the banner and later polls do not bring it back', async () => {
    latest = noticeRecord()
    const wrapper = await mountBanner()

    await wrapper.find('[data-maintenance-dismiss]').trigger('click')
    expect(wrapper.find('[data-maintenance-notice]').exists()).toBe(false)

    await settle(MAINTENANCE_POLL_MS * 3)
    expect(wrapper.find('[data-maintenance-notice]').exists()).toBe(false)
  })

  it('a failing poll (PocketBase restarting) shows nothing and the next poll retries', async () => {
    failPolls = true
    const wrapper = await mountBanner()
    expect(wrapper.find('[data-maintenance-notice]').exists()).toBe(false)

    failPolls = false
    latest = noticeRecord()
    await settle(MAINTENANCE_POLL_MS)

    expect(wrapper.find('[data-maintenance-notice]').exists()).toBe(true)
  })

  it('stops polling when unmounted', async () => {
    const wrapper = await mountBanner()
    const callsWhileMounted = fetchMock.mock.calls.length
    wrapper.unmount()
    mounted.pop()

    await settle(MAINTENANCE_POLL_MS * 3)
    expect(fetchMock.mock.calls.length).toBe(callsWhileMounted)
  })
})
