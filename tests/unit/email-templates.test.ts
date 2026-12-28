import { describe, it, expect } from 'vitest'
import {
  verificationEmailTemplate,
  passwordResetEmailTemplate,
  emailChangeEmailTemplate
} from '../../server/utils/emailTemplates'

describe('email templates', () => {
  it('verification email carries the verification link', () => {
    const { subject, html } = verificationEmailTemplate('Alice', 'https://example.com/verify?token=abc')
    expect(subject).toContain('Verify Your Email')
    expect(html).toContain('https://example.com/verify?token=abc')
    expect(html).toContain('Alice')
  })

  it('password reset email carries the reset link', () => {
    const { subject, html } = passwordResetEmailTemplate('Alice', 'https://example.com/reset-password?token=abc')
    expect(subject).toContain('Reset Your Password')
    expect(html).toContain('/reset-password?token=abc')
  })

  it('email change email names the new address and carries the confirm link', () => {
    const { subject, html } = emailChangeEmailTemplate('Alice', 'https://example.com/verify?token=abc', 'alice@newmail.example')
    expect(subject).toContain('Confirm Your New Email')
    expect(html).toContain('alice@newmail.example')
    expect(html).toContain('https://example.com/verify?token=abc')
  })
})
