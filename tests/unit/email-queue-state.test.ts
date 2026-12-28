import { describe, it, expect } from 'vitest'
import { MAX_EMAIL_ATTEMPTS, retryDelaySeconds, isDueToAttempt, hasExceededAttempts } from '../../server/utils/emailQueueState'

describe('retryDelaySeconds', () => {
  it('returns 0 for a row that has never been attempted', () => {
    expect(retryDelaySeconds(0)).toBe(0)
  })

  it('grows with each failed attempt', () => {
    expect(retryDelaySeconds(1)).toBe(60)
    expect(retryDelaySeconds(2)).toBe(120)
    expect(retryDelaySeconds(3)).toBe(180)
  })
})

describe('isDueToAttempt', () => {
  it('is due immediately when never attempted', () => {
    expect(isDueToAttempt({ attempts: 0, lastAttemptAt: 0 }, 1_000_000)).toBe(true)
  })

  it('is not due until the retry window has passed', () => {
    const now = 10_000_000
    expect(isDueToAttempt({ attempts: 1, lastAttemptAt: now - 10_000 }, now)).toBe(false)
    expect(isDueToAttempt({ attempts: 1, lastAttemptAt: now - 61_000 }, now)).toBe(true)
  })

  it('never runs once the attempt cap is reached', () => {
    expect(isDueToAttempt({ attempts: MAX_EMAIL_ATTEMPTS, lastAttemptAt: 0 }, 1_000_000)).toBe(false)
  })
})

describe('hasExceededAttempts', () => {
  it('turns true at the cap', () => {
    expect(hasExceededAttempts(2)).toBe(false)
    expect(hasExceededAttempts(MAX_EMAIL_ATTEMPTS)).toBe(true)
  })
})
