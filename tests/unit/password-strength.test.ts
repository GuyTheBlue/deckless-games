import { describe, expect, it } from 'vitest'
import { usePasswordStrength } from '../../app/composables/usePasswordStrength'

const { requirements, getScore, suggestPassword, unmetRequirements, passwordIssue } = usePasswordStrength()

describe('usePasswordStrength — requirements', () => {
  it('exposes the six ported rules in display order', () => {
    expect(requirements.map(r => r.id)).toEqual(['length', 'uppercase', 'lowercase', 'number', 'special', 'nospaces'])
    expect(requirements.map(r => r.label)).toEqual([
      'At least 8 characters',
      'One uppercase letter',
      'One lowercase letter',
      'One number',
      'One symbol (!@#$%^&*)',
      'No spaces allowed'
    ])
  })

  it('each rule tests only its own concern', () => {
    const byId = Object.fromEntries(requirements.map(r => [r.id, r.test]))
    expect(byId.length!('abcdefgh')).toBe(true)
    expect(byId.length!('abcdefg')).toBe(false)
    expect(byId.uppercase!('A')).toBe(true)
    expect(byId.uppercase!('a')).toBe(false)
    expect(byId.lowercase!('a')).toBe(true)
    expect(byId.lowercase!('A')).toBe(false)
    expect(byId.number!('abc1')).toBe(true)
    expect(byId.number!('abcd')).toBe(false)
    expect(byId.special!('abc!')).toBe(true)
    expect(byId.special!('abc@')).toBe(true)
    expect(byId.special!('abc#')).toBe(true)
    expect(byId.special!('abc1')).toBe(false)
    expect(byId.nospaces!('abc def')).toBe(false)
    expect(byId.nospaces!('abcdef')).toBe(true)
  })
})

describe('usePasswordStrength — getScore', () => {
  it('counts met requirements from 0 to 6', () => {
    expect(getScore('')).toBe(0)
    expect(getScore('abcdefgh')).toBe(3) // length + lowercase + nospaces
    expect(getScore('Abcdefg1')).toBe(5) // all but symbol
    expect(getScore('Abcdefg1!')).toBe(6)
    expect(getScore('Abc def1!')).toBe(5) // spaces break nospaces
    expect(getScore('a')).toBe(2) // lowercase + nospaces
  })
})

describe('usePasswordStrength — unmetRequirements / passwordIssue', () => {
  it('lists unmet rules in order', () => {
    expect(unmetRequirements('Abcdefg1!')).toEqual([])
    expect(unmetRequirements('abc').map(r => r.id)).toEqual(['length', 'uppercase', 'number', 'special'])
  })

  it('returns the first unmet rule as a human error, null when valid', () => {
    expect(passwordIssue('Abcdefg1!')).toBeNull()
    expect(passwordIssue('')).toBe('Password must be at least 8 characters.')
    expect(passwordIssue('abcdefgh')).toBe('Password must contain an uppercase letter.')
    expect(passwordIssue('Abcdefgh')).toBe('Password must contain a number.')
    expect(passwordIssue('Abcdefg1')).toBe('Password must contain a symbol (!@#$%^&*).')
    expect(passwordIssue('Abc def1!')).toBe('Password cannot contain spaces.')
  })
})

describe('usePasswordStrength — suggestPassword', () => {
  it('builds a valid password from a typed base', () => {
    for (const base of ['hello', 'game', 'guy meaker', 'AAAA', '1234', 'x']) {
      const suggestion = suggestPassword(base)
      expect(getScore(suggestion), `suggestion for ${base}: ${suggestion}`).toBe(6)
      expect(passwordIssue(suggestion)).toBeNull()
      expect(suggestion).not.toMatch(/\s/)
      expect(suggestion.length).toBeGreaterThanOrEqual(8)
    }
  })

  it('generates a strong password when given an empty or too-short base', () => {
    for (const base of ['', 'ab']) {
      for (let i = 0; i < 20; i++) {
        const suggestion = suggestPassword(base)
        expect(getScore(suggestion), suggestion).toBe(6)
      }
    }
  })

  it('returns a valid password even when handed an already-strong one', () => {
    const suggestion = suggestPassword('Abcdefg1!')
    expect(getScore(suggestion)).toBe(6)
  })
})
