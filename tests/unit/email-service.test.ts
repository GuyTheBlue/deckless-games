import { beforeEach, describe, expect, it, vi } from 'vitest'
import type PocketBase from 'pocketbase'
import type { EmailQueueRow, EmailQueueStatus } from '../../server/utils/emailQueue'
import {
  describeEmailOutcome,
  emailService,
  getEmail,
  sendEmail,
  waitForEmailOutcome
} from '../../server/utils/emailService'
import type { EmailOutcome } from '../../server/utils/emailService'

/**
 * The service is the app's only door to outgoing mail, so these tests pin the
 * two things that matter about it: it writes jobs to the queue (and nothing
 * else), and it reads the worker's outcome back honestly — SENT, FAILED, or
 * "nobody picked it up" — without confusing one for another.
 * Ported from tappdraw's emailService.test.ts.
 */

const mocks = vi.hoisted(() => ({
  enqueueEmail: vi.fn(),
  getEmailQueueRow: vi.fn()
}))

vi.mock('../../server/utils/emailQueue', () => ({
  enqueueEmail: mocks.enqueueEmail,
  getEmailQueueRow: mocks.getEmailQueueRow
}))

const pb = { collection: () => ({}) } as unknown as PocketBase

function row(overrides: Partial<EmailQueueRow> = {}): EmailQueueRow {
  return {
    id: 'q1',
    to: 'guy@example.com',
    subject: "Guy's Games email test",
    html: '<p>test</p>',
    emailType: 'test',
    status: 'PENDING',
    attempts: 0,
    lastAttemptAt: 0,
    lastError: '',
    created: '2026-12-11 11:30:00.000Z',
    ...overrides
  }
}

/** Serve a scripted sequence of statuses; the last one repeats. */
function scriptRows(statuses: EmailQueueStatus[], overrides: Partial<EmailQueueRow> = {}) {
  let index = 0
  mocks.getEmailQueueRow.mockImplementation(async () => {
    const status = statuses[Math.min(index, statuses.length - 1)] ?? 'PENDING'
    index += 1
    return row({
      status,
      ...(status === 'SENT' ? { attempts: 1, lastAttemptAt: Date.parse('2026-12-11T11:30:05.000Z') } : {}),
      ...(status === 'FAILED' ? { attempts: 3, lastError: 'Invalid login: 535' } : {}),
      ...overrides
    })
  })
}

describe('sendEmail', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('hands the whole job to the queue and returns the row', async () => {
    const created = row()
    mocks.enqueueEmail.mockResolvedValue(created)

    const result = await sendEmail(pb, {
      to: 'guy@example.com',
      subject: "Guy's Games email test",
      html: '<p>hi</p>',
      emailType: 'test'
    })

    expect(mocks.enqueueEmail).toHaveBeenCalledWith(pb, {
      to: 'guy@example.com',
      subject: "Guy's Games email test",
      html: '<p>hi</p>',
      emailType: 'test'
    })
    expect(result).toBe(created)
  })

  it('exposes the same function on the grouped service object', () => {
    expect(emailService.sendEmail).toBe(sendEmail)
    expect(emailService.getEmail).toBe(getEmail)
  })
})

describe('waitForEmailOutcome', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  /** A fake clock so the poll loop runs instantly and the wait is measurable. */
  function clock() {
    let t = 0
    return {
      now: () => t,
      sleep: async (ms: number) => { t += ms },
      elapsed: () => t
    }
  }

  it('returns a SENT row without sleeping', async () => {
    scriptRows(['SENT'])
    const c = clock()
    const sleep = vi.fn(c.sleep)

    const outcome = await waitForEmailOutcome(pb, 'q1', { now: c.now, sleep, timeoutMs: 5000, intervalMs: 500 })

    expect(outcome.status).toBe('SENT')
    expect(outcome.timedOut).toBe(false)
    expect(sleep).not.toHaveBeenCalled()
    expect(mocks.getEmailQueueRow).toHaveBeenCalledWith(pb, 'q1')
  })

  it('polls while the row is PENDING and stops on SENT', async () => {
    scriptRows(['PENDING', 'PENDING', 'SENT'])
    const c = clock()
    const sleep = vi.fn(c.sleep)

    const outcome = await waitForEmailOutcome(pb, 'q1', { now: c.now, sleep, timeoutMs: 5000, intervalMs: 500 })

    expect(outcome.status).toBe('SENT')
    expect(sleep).toHaveBeenCalledTimes(2)
    expect(sleep).toHaveBeenCalledWith(500)
    expect(mocks.getEmailQueueRow).toHaveBeenCalledTimes(3)
  })

  it('reports a still-PENDING row as timedOut, not as a failure', async () => {
    scriptRows(['PENDING'])
    const c = clock()
    const sleep = vi.fn(c.sleep)

    const outcome = await waitForEmailOutcome(pb, 'q1', { now: c.now, sleep, timeoutMs: 2000, intervalMs: 500 })

    expect(outcome.status).toBe('PENDING')
    expect(outcome.timedOut).toBe(true)
    expect(outcome.waitedMs).toBe(2000)
    // 0 → 500 → 1000 → 1500, then the cap is hit at 2000.
    expect(sleep).toHaveBeenCalledTimes(4)
    expect(c.elapsed()).toBe(2000)
  })

  it('never sleeps past the timeout on the last interval', async () => {
    scriptRows(['PENDING'])
    const c = clock()
    const sleep = vi.fn(c.sleep)

    await waitForEmailOutcome(pb, 'q1', { now: c.now, sleep, timeoutMs: 600, intervalMs: 500 })

    expect(sleep.mock.calls.map(call => call[0])).toEqual([500, 100])
  })

  it('returns a FAILED row without waiting for more', async () => {
    scriptRows(['FAILED'])
    const c = clock()

    const outcome = await waitForEmailOutcome(pb, 'q1', { now: c.now, sleep: c.sleep, timeoutMs: 5000, intervalMs: 500 })

    expect(outcome.status).toBe('FAILED')
    expect(outcome.timedOut).toBe(false)
    expect(outcome.row.lastError).toBe('Invalid login: 535')
  })

  it('propagates a read error instead of inventing a status', async () => {
    mocks.getEmailQueueRow.mockRejectedValue(new Error('pocketbase down'))

    await expect(waitForEmailOutcome(pb, 'q1', { timeoutMs: 100 })).rejects.toThrow('pocketbase down')
  })
})

describe('describeEmailOutcome', () => {
  function outcome(overrides: Partial<EmailQueueRow> = {}, rest: Partial<EmailOutcome> = {}): EmailOutcome {
    const r = row(overrides)
    return {
      row: r,
      status: r.status,
      timedOut: r.status === 'PENDING',
      waitedMs: 15000,
      ...rest
    }
  }

  it('reports a send with the recipient and the worker timestamp', () => {
    const report = describeEmailOutcome(outcome({ status: 'SENT', attempts: 1, lastAttemptAt: Date.parse('2026-12-11T11:30:05.000Z') }), 'guy@example.com')

    expect(report.success).toBe(true)
    expect(report.kind).toBe('sent')
    expect(report.message).toContain('guy@example.com')
    expect(report.message).toMatch(/\d{2}:\d{2}/)
  })

  it('carries the worker lastError when it gave up', () => {
    const report = describeEmailOutcome(
      outcome({ status: 'FAILED', attempts: 3, lastError: 'Invalid login: 535 Authentication failed' }),
      'guy@example.com'
    )

    expect(report.success).toBe(false)
    expect(report.kind).toBe('failed')
    expect(report.message).toContain('Invalid login: 535 Authentication failed')
    expect(report.message).toContain('3 attempt')
  })

  it('names a stale queue as "worker not draining" when nobody has tried', () => {
    const report = describeEmailOutcome(outcome({ status: 'PENDING', attempts: 0 }), 'guy@example.com', 15)

    expect(report.success).toBe(false)
    expect(report.kind).toBe('not_drained')
    expect(report.message).toContain('Worker not draining')
    expect(report.message).toContain('15s')
  })

  it('distinguishes a retrying row from a never-picked-up one', () => {
    const report = describeEmailOutcome(
      outcome({ status: 'PENDING', attempts: 1, lastError: 'socket closed' }),
      'guy@example.com'
    )

    expect(report.success).toBe(false)
    expect(report.kind).toBe('retrying')
    expect(report.message).toContain('tried 1 time')
    expect(report.message).toContain('socket closed')
  })
})
