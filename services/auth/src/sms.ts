import type { AuthEnv } from './env.js'

function isBypass(destination: string, env: AuthEnv): boolean {
  if (!env.OTP_TEST_BYPASS_DESTINATIONS) return false
  const list = env.OTP_TEST_BYPASS_DESTINATIONS.split(',').map((s) => s.trim())
  return list.includes(destination)
}

export async function sendSms(to: string, body: string, env: AuthEnv): Promise<void> {
  if (isBypass(to, env)) return

  const sid = env.TWILIO_ACCOUNT_SID
  const token = env.TWILIO_AUTH_TOKEN
  const from = env.TWILIO_FROM_PHONE
  if (!sid || !token || !from) {
    throw new Error(
      'Twilio credentials not configured. Add destination to OTP_TEST_BYPASS_DESTINATIONS for local dev.',
    )
  }

  const url = `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`
  const creds = Buffer.from(`${sid}:${token}`).toString('base64')
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${creds}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ To: to, From: from, Body: body }).toString(),
  })
  if (!res.ok) {
    throw new Error(`Twilio error ${res.status}`)
  }
}
