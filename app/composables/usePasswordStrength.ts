/**
 * Password strength rules — ported from tappdraw's
 * `app/composables/usePasswordStrength.ts`.
 *
 * One source of truth for the six requirements the register / reset screens
 * show and enforce:
 *   - length >= 8
 *   - one uppercase, one lowercase, one number, one symbol
 *   - no whitespace
 *
 * `getScore()` counts met requirements (0-6), `suggestPassword()` mutates the
 * typed text (or invents a memorable one when nothing useful is typed) until
 * it passes every rule, `passwordIssue()` returns the first human error for a
 * form submit. No Nuxt context needed — pure and unit-testable.
 */

export interface StrengthRequirement {
  id: string
  label: string
  test: (pw: string) => boolean
}

/** Matches every symbol the symbol rule accepts (same class as tappdraw). */
const SPECIAL_CHARS_RE = /[!@#$%^&*()_+\-=[\]{};':"`,./<>?|\\~]/

/** Submit-time error copy, keyed by requirement id. */
const REQUIREMENT_ERRORS: Record<string, string> = {
  length: 'Password must be at least 8 characters.',
  uppercase: 'Password must contain an uppercase letter.',
  lowercase: 'Password must contain a lowercase letter.',
  number: 'Password must contain a number.',
  special: 'Password must contain a symbol (!@#$%^&*).',
  nospaces: 'Password cannot contain spaces.'
}

/** Game-flavoured word pool for generated passwords (tappdraw used its own). */
const SUGGEST_WORDS = ['Game', 'Card', 'Trivia', 'Score', 'Play', 'Deck', 'Turn', 'Quiz', 'Pixel', 'Token']

export interface PasswordStrength {
  requirements: StrengthRequirement[]
  getScore: (password: string) => number
  suggestPassword: (base: string) => string
  unmetRequirements: (password: string) => StrengthRequirement[]
  passwordIssue: (password: string) => string | null
}

export function usePasswordStrength(): PasswordStrength {
  const requirements: StrengthRequirement[] = [
    { id: 'length', label: 'At least 8 characters', test: pw => pw.length >= 8 },
    { id: 'uppercase', label: 'One uppercase letter', test: pw => /[A-Z]/.test(pw) },
    { id: 'lowercase', label: 'One lowercase letter', test: pw => /[a-z]/.test(pw) },
    { id: 'number', label: 'One number', test: pw => /[0-9]/.test(pw) },
    { id: 'special', label: 'One symbol (!@#$%^&*)', test: pw => SPECIAL_CHARS_RE.test(pw) },
    { id: 'nospaces', label: 'No spaces allowed', test: pw => !/\s/.test(pw) }
  ]

  // Calculate score between 0 and 6
  const getScore = (password: string): number => {
    if (!password) return 0
    return requirements.reduce((score, req) => score + (req.test(password) ? 1 : 0), 0)
  }

  /** Requirements the password does not satisfy yet, in display order. */
  const unmetRequirements = (password: string): StrengthRequirement[] => {
    return requirements.filter(req => !req.test(password))
  }

  /** First unmet requirement as a human error message, or null when valid. */
  const passwordIssue = (password: string): string | null => {
    for (const req of requirements) {
      if (!req.test(password)) return REQUIREMENT_ERRORS[req.id] ?? 'Password does not meet the requirements.'
    }
    return null
  }

  // Suggest a strong password derived from what the user typed
  const suggestPassword = (base: string): string => {
    const symbolPool = ['!', '@', '#', '$', '%', '&', '*']
    const randomSym = () => symbolPool[Math.floor(Math.random() * symbolPool.length)]!
    // Insert a string at a varied inner position (not always the tail)
    const insertAt = (str: string, insert: string, pos?: number): string => {
      const safePos = pos ?? (Math.floor(Math.random() * Math.max(str.length - 1, 1)) + 1)
      return str.slice(0, safePos) + insert + str.slice(safePos)
    }

    const sym = randomSym() // Pick one symbol for this entire suggestion run

    if (!base || base.length < 3) {
      // Nothing useful typed — generate a memorable random password
      const word1 = SUGGEST_WORDS[Math.floor(Math.random() * SUGGEST_WORDS.length)]!
      const word2 = SUGGEST_WORDS[Math.floor(Math.random() * SUGGEST_WORDS.length)]!
      const num = Math.floor(Math.random() * 90 + 10)
      // Vary the structure so it doesn't always follow the same pattern
      const patterns = [
        `${word1}${sym}${word2}${num}`,
        `${word1}${num}${sym}${word2}`,
        `${sym}${word1}${word2}${num}`
      ]
      return patterns[Math.floor(Math.random() * patterns.length)]!
    }

    // Step 1: Clean spaces → hyphens (hyphens count as a symbol, so this is intentional)
    let mutated = base.replace(/\s+/g, '-')

    // Step 2: Leet-speak a lowercase vowel inside the word to satisfy the number rule
    // Scan from position 1 to avoid touching any leading symbol character
    if (!/[0-9]/.test(mutated)) {
      const leetMap: Record<string, string> = { a: '4', e: '3', i: '1', o: '0', u: '6', s: '5' }
      const chars = mutated.split('')
      let replaced = false
      for (let i = 1; i < chars.length; i++) {
        const ch = chars[i]
        if (ch !== undefined && leetMap[ch]) {
          chars[i] = leetMap[ch]!
          replaced = true
          break
        }
      }
      mutated = chars.join('')
      // No leet-mappable character found — insert a digit at a varied inner position
      if (!replaced) mutated = insertAt(mutated, '7')
    }

    // Step 3: Find the first actual LETTER and capitalise it
    // (position 0 might be a hyphen or symbol — so we scan, not just charAt(0))
    if (!/[A-Z]/.test(mutated)) {
      const firstLetterIdx = mutated.search(/[a-z]/)
      if (firstLetterIdx !== -1) {
        mutated = mutated.slice(0, firstLetterIdx) + mutated.charAt(firstLetterIdx).toUpperCase() + mutated.slice(firstLetterIdx + 1)
      }
      else {
        mutated = insertAt(mutated, 'X') // No letters at all — inject one
      }
    }

    // Step 4: Ensure at least one lowercase letter exists
    if (!/[a-z]/.test(mutated)) {
      mutated += 'x'
    }

    // Step 5: Ensure a symbol is present (hyphens from step 1 already satisfy this)
    if (!SPECIAL_CHARS_RE.test(mutated)) {
      mutated = insertAt(mutated, sym)
    }

    // Step 6: Ensure minimum length of 8
    while (mutated.length < 8) {
      mutated += 'z'
    }

    // Final safety pass — if score is still not perfect, force-append what's missing
    // This should never be needed but acts as an absolute guarantee
    if (getScore(mutated) < requirements.length) {
      if (!/[A-Z]/.test(mutated)) mutated = 'X' + mutated
      if (!/[a-z]/.test(mutated)) mutated += 'x'
      if (!/[0-9]/.test(mutated)) mutated = insertAt(mutated, '9')
      if (!SPECIAL_CHARS_RE.test(mutated)) mutated += sym
      while (mutated.length < 8) mutated += 'z'
    }

    return mutated
  }

  return {
    requirements,
    getScore,
    suggestPassword,
    unmetRequirements,
    passwordIssue
  }
}
