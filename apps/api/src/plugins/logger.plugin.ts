import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify'
import fp from 'fastify-plugin'
import { createLogger, type Logger } from '@voyago/logger'
import { env } from '../env.js'

declare module 'fastify' {
  interface FastifyInstance {
    logger: Logger
  }
}

export const loggerPlugin = fp(async (app: FastifyInstance) => {
  const logger = createLogger({ level: env.LOG_LEVEL })
  app.decorate('logger', logger)

  app.addHook('onRequest', async (req: FastifyRequest) => {
    const child = logger.child({ correlationId: req.correlationId })
    child.info({ method: req.method, url: req.url }, 'incoming request')
    // Attach child logger to request for use in route handlers
    ;(req as FastifyRequest & { log: Logger }).log = child
  })

  app.addHook('onResponse', async (req: FastifyRequest, reply: FastifyReply) => {
    logger.info(
      { correlationId: req.correlationId, method: req.method, url: req.url, statusCode: reply.statusCode },
      'request completed',
    )
  })
})
