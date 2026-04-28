import type { FastifyInstance } from 'fastify'
import fp from 'fastify-plugin'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const pkg = JSON.parse(readFileSync(join(__dirname, '../../package.json'), 'utf-8')) as {
  version: string
}

const startTime = Date.now()

export const healthPlugin = fp(async (app: FastifyInstance) => {
  app.get(
    '/health',
    {
      config: { rateLimit: false },
    },
    async (_req, reply) => {
      return reply.status(200).send({
        status: 'ok',
        version: pkg.version,
        uptimeSeconds: Math.floor((Date.now() - startTime) / 1000),
        checks: {
          // db + redis checks are wired in Phase 2 when connections are established
        },
      })
    },
  )
})
