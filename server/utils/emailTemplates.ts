/**
 * Deckless Card Bored Games transactional email templates (ported from tappdraw, re-branded).
 *
 * Note: PocketBase's own auth emails (password reset via
 * onMailerRecordPasswordResetSend in pb_hooks/email-queue.pb.js) are rendered
 * from the users collection's `resetPasswordTemplate`
 * (pb_migrations/1798560100_users_password_reset.js), not from here. These
 * templates are for jobs the Nuxt app enqueues itself through
 * `emailService.sendEmail`.
 */
export interface EmailContent {
  subject: string
  html: string
}

interface EmailShell {
  heading: string
  body: string
  ctaText: string
  ctaUrl: string
  mutedNote: string
}

// Shared HTML shell for the "link-button" emails (verification, password reset,
// email change) — one place to style, reused by all three templates.
const emailShell = ({ heading, body, ctaText, ctaUrl, mutedNote }: EmailShell): string => `
  <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; background-color: #f8fafc; padding: 40px; border-radius: 12px; border: 1px solid #e2e8f0;">
    <h2 style="color: #0f172a; margin-top: 0;">${heading}</h2>
    <p style="color: #475569; font-size: 16px; line-height: 1.5;">${body}</p>

    <div style="text-align: center; margin: 30px 0;">
      <a href="${ctaUrl}" style="background-color: #0ea5e9; color: #ffffff; padding: 14px 28px; border-radius: 8px; font-weight: bold; text-decoration: none; display: inline-block; font-size: 16px;">${ctaText}</a>
    </div>

    <p style="color: #64748b; font-size: 12px;">${mutedNote}</p>
  </div>
`

export const verificationEmailTemplate = (name: string, verificationUrl: string): EmailContent => {
  return {
    subject: 'Deckless Card Bored Games - Verify Your Email Address',
    html: emailShell({
      heading: `Verify Your Email, ${name}`,
      body: 'Thanks for signing up. Click the button below to verify your email address and finish setting up your player account.',
      ctaText: 'Verify Email Address',
      ctaUrl: verificationUrl,
      mutedNote: 'If you did not register for Deckless Card Bored Games, please ignore this email.'
    })
  }
}

export const passwordResetEmailTemplate = (name: string, resetUrl: string): EmailContent => {
  return {
    subject: 'Deckless Card Bored Games - Reset Your Password',
    html: emailShell({
      heading: `Password Reset Request, ${name}`,
      body: 'We received a request to reset your password. Click the button below to choose a new one.',
      ctaText: 'Reset Password',
      ctaUrl: resetUrl,
      mutedNote: 'This reset link will expire in 24 hours. If you did not request this reset, you can safely ignore this email.'
    })
  }
}

export const emailChangeEmailTemplate = (name: string, confirmUrl: string, newEmail: string): EmailContent => {
  return {
    subject: 'Deckless Card Bored Games - Confirm Your New Email Address',
    html: emailShell({
      heading: `Confirm Your New Email, ${name}`,
      body: `You asked to change the email address on your Deckless Card Bored Games account to <strong>${newEmail}</strong>. Click the button below to confirm — your sign-in email is updated the moment you click.`,
      ctaText: 'Confirm New Email',
      ctaUrl: confirmUrl,
      mutedNote: 'This link will expire in 24 hours. If you did not request this change, you can safely ignore this email — your current email address stays the same.'
    })
  }
}
