import type { AuthEnv } from './env.js'

function isBypass(destination: string, env: AuthEnv): boolean {
  if (!env.OTP_TEST_BYPASS_DESTINATIONS) return false
  const list = env.OTP_TEST_BYPASS_DESTINATIONS.split(',').map((s) => s.trim())
  return list.includes(destination)
}

export async function sendEmail(
  to: string,
  subject: string,
  html: string,
  env: AuthEnv,
): Promise<void> {
  if (isBypass(to, env)) return

  if (!env.RESEND_API_KEY) {
    throw new Error(
      'RESEND_API_KEY not configured. Add destination to OTP_TEST_BYPASS_DESTINATIONS for local dev.',
    )
  }

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: env.RESEND_FROM_EMAIL,
      to: [to],
      subject,
      html,
    }),
  })
  if (!res.ok) {
    throw new Error(`Resend error ${res.status}`)
  }
}
