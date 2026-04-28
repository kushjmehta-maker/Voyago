import type { FastifyInstance } from 'fastify'
import fp from 'fastify-plugin'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { sql } from 'drizzle-orm'
import { Redis } from 'ioredis'
import type { Db } from '@voyago/db'

const __dirname = dirname(fileURLToPath(import.meta.url))
const pkg = JSON.parse(readFileSync(join(__dirname, '../../package.json'), 'utf-8')) as {
  version: string
}

const startTime = Date.now()

export const healthPlugin = fp(async (app: FastifyInstance, opts: { db: Db; redisUrl: string }) => {
  app.get(
    '/health',
    {
      config: { rateLimit: false },
    },
    async (_req, reply) => {
      const checks: Record<string, string> = {}

      try {
        await opts.db.execute(sql`SELECT 1`)
        checks['db'] = 'ok'
      } catch {
        checks['db'] = 'error'
      }

      try {
        const redis = new Redis(opts.redisUrl, { lazyConnect: true, enableOfflineQueue: false })
        redis.on('error', () => undefined)
        await redis.connect()
        await redis.ping()
        await redis.quit()
        checks['redis'] = 'ok'
      } catch {
        checks['redis'] = 'error'
      }

      const allOk = Object.values(checks).every((v) => v === 'ok')

      return reply.status(allOk ? 200 : 503).send({
        status: allOk ? 'ok' : 'degraded',
        version: pkg.version,
        uptimeSeconds: Math.floor((Date.now() - startTime) / 1000),
        checks,
      })
    },
  )
})
