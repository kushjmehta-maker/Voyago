import { z } from 'zod'
import 'dotenv/config'

const Schema = z.object({
  NODE_ENV: z.enum(['development', 'staging', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url(),
  CORRELATION_HEADER: z.string().default('x-correlation-id'),
  // Auth
  JWT_SECRET: z.string().min(64, 'JWT_SECRET must be at least 64 characters'),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().default(900),
  JWT_REFRESH_TTL_SECONDS: z.coerce.number().default(2592000),
  TWILIO_ACCOUNT_SID: z.string().optional(),
  TWILIO_AUTH_TOKEN: z.string().optional(),
  TWILIO_FROM_PHONE: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  RESEND_FROM_EMAIL: z.string().default('hello@voyago.app'),
  OTP_RATE_LIMIT_PER_HOUR: z.coerce.number().default(5),
  OTP_TEST_BYPASS_DESTINATIONS: z.string().default(''),
  // AI worker
  AI_WORKER_URL: z.string().url().default('http://localhost:8000'),
  // Place enrichment
  GOOGLE_PLACES_API_KEY: z.string().optional(),
  GOOGLE_PLACES_DAILY_BUDGET_USD: z.coerce.number().default(5),
  OSM_NOMINATIM_URL: z.string().url().default('https://nominatim.openstreetmap.org'),
  OSM_USER_AGENT: z.string().default('voyago-api/1.0 (ops@voyago.app)'),
  // Routing
  MAPBOX_ACCESS_TOKEN: z.string().optional(),
  ROUTING_DEFAULT_MODE: z.enum(['scooter', 'drive', 'walk']).default('scooter'),
  // Affiliate partners
  BOOKING_COM_AFFILIATE_ID: z.string().default('voyago'),
  MMT_AFFILIATE_ID: z.string().default('voyago'),
  AGODA_AFFILIATE_ID: z.string().default('voyago'),
  // Observability
  SENTRY_DSN: z.string().url().optional(),
  OTEL_ENABLED: z.enum(['true', 'false']).default('false'),
  OTEL_EXPORTER_OTLP_ENDPOINT: z.string().url().optional(),
  HONEYCOMB_API_KEY: z.string().optional(),
  BETTERSTACK_WEBHOOK_URL: z.string().url().optional(),
})

export const env = Schema.parse(process.env)
export type Env = z.infer<typeof Schema>
