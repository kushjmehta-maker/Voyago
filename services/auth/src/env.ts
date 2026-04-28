import { z } from 'zod'

export const AuthEnvSchema = z.object({
  JWT_SECRET: z.string().min(64, 'JWT_SECRET must be at least 64 characters'),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().default(900),
  JWT_REFRESH_TTL_SECONDS: z.coerce.number().default(2592000),
  TWILIO_ACCOUNT_SID: z.string().optional(),
  TWILIO_AUTH_TOKEN: z.string().optional(),
  TWILIO_FROM_PHONE: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  RESEND_FROM_EMAIL: z.string().default('hello@voyago.app'),
  OTP_RATE_LIMIT_PER_HOUR: z.coerce.number().default(5),
  // Comma-separated phone numbers / emails that always receive code 000000 (no real send)
  OTP_TEST_BYPASS_DESTINATIONS: z.string().default(''),
})

export type AuthEnv = z.infer<typeof AuthEnvSchema>

export function parseAuthEnv(): AuthEnv {
  return AuthEnvSchema.parse(process.env)
}
