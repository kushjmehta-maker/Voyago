import { z } from 'zod'
import 'dotenv/config'

const Schema = z.object({
  NODE_ENV: z.enum(['development', 'staging', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url(),
  CORRELATION_HEADER: z.string().default('x-correlation-id'),
})

export const env = Schema.parse(process.env)
export type Env = z.infer<typeof Schema>
