import { hash as bcryptHash, compare as bcryptCompare } from 'bcryptjs'
import { eq, and, isNull, gt, count } from 'drizzle-orm'
import type { Db, OtpAttempt } from '@voyago/db'
import { otpAttempts } from '@voyago/db'
import { AppError } from '@voyago/shared-types'
import { sendSms } from './sms.js'
import { sendEmail } from './email.js'
import type { AuthEnv } from './env.js'

const BCRYPT_ROUNDS = 10
const BYPASS_CODE = '000000'

function isBypass(destination: string, env: AuthEnv): boolean {
  if (!env.OTP_TEST_BYPASS_DESTINATIONS) return false
  const list = env.OTP_TEST_BYPASS_DESTINATIONS.split(',').map((s) => s.trim())
  return list.includes(destination)
}

function smsTemplate(code: string): string {
  return `Your Voyago verification code is ${code}. Valid for 5 minutes.`
}

function emailTemplate(code: string): string {
  return `<p>Your Voyago code is <strong>${code}</strong>. Valid for 10 minutes.</p>`
}

function randomDigits(len: number): string {
  let out = ''
  while (out.length < len) {
    out += Math.floor(Math.random() * 10).toString()
  }
  return out
}

export async function requestOtp(
  db: Db,
  env: AuthEnv,
  input: {
    channel: 'phone' | 'email'
    destination: string
    ip: string | undefined
    userAgent: string | undefined
  },
): Promise<{ id: string; expiresAt: Date; attemptsLeft: number }> {
  // Rate-limit check: max OTP_RATE_LIMIT_PER_HOUR requests per destination per hour
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000)
  const [row] = await db
    .select({ value: count() })
    .from(otpAttempts)
    .where(
      and(eq(otpAttempts.destination, input.destination), gt(otpAttempts.createdAt, oneHourAgo)),
    )
  const recentCount = row?.value ?? 0
  if (recentCount >= env.OTP_RATE_LIMIT_PER_HOUR) {
    throw new AppError('rate_limit.exceeded', 429, 'Too many OTP requests. Please try again later.')
  }

  const code = isBypass(input.destination, env) ? BYPASS_CODE : randomDigits(6)
  const codeHash = await bcryptHash(code, BCRYPT_ROUNDS)
  const ttlMs = input.channel === 'phone' ? 5 * 60_000 : 10 * 60_000
  const expiresAt = new Date(Date.now() + ttlMs)

  const [otp] = await db
    .insert(otpAttempts)
    .values({
      channel: input.channel,
      destination: input.destination,
      codeHash,
      expiresAt,
      ip: input.ip,
      userAgent: input.userAgent,
    })
    .returning()

  if (input.channel === 'phone') {
    await sendSms(input.destination, smsTemplate(code), env)
  } else {
    await sendEmail(input.destination, 'Your Voyago code', emailTemplate(code), env)
  }

  return { id: otp!.id, expiresAt: otp!.expiresAt, attemptsLeft: otp!.attemptsLeft }
}

export async function verifyOtp(
  db: Db,
  input: { channel: 'phone' | 'email'; destination: string; code: string },
): Promise<void> {
  const now = new Date()

  // Find the most recent unconsumed, unexpired OTP for this destination
  const [otp] = await db
    .select()
    .from(otpAttempts)
    .where(
      and(
        eq(otpAttempts.destination, input.destination),
        eq(otpAttempts.channel, input.channel),
        isNull(otpAttempts.consumedAt),
        gt(otpAttempts.expiresAt, now),
      ),
    )
    .orderBy(otpAttempts.createdAt)
    .limit(1)

  if (!otp) {
    throw new AppError('auth.otp.expired', 401, 'OTP has expired or does not exist.')
  }

  if (otp.attemptsLeft <= 0) {
    throw new AppError('auth.otp.locked', 401, 'Too many failed attempts. Request a new code.')
  }

  const valid = await bcryptCompare(input.code, otp.codeHash)
  if (!valid) {
    const remaining = otp.attemptsLeft - 1
    await db
      .update(otpAttempts)
      .set({ attemptsLeft: remaining as OtpAttempt['attemptsLeft'] })
      .where(eq(otpAttempts.id, otp.id))

    if (remaining <= 0) {
      throw new AppError('auth.otp.locked', 401, 'Too many failed attempts. Request a new code.')
    }
    throw new AppError('auth.otp.invalid', 401, 'Incorrect verification code.')
  }

  // Mark as consumed
  await db.update(otpAttempts).set({ consumedAt: now }).where(eq(otpAttempts.id, otp.id))
}
