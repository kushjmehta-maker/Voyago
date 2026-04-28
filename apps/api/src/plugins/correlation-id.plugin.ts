import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify'
import fp from 'fastify-plugin'
import { randomUUID } from 'node:crypto'

declare module 'fastify' {
  interface FastifyRequest {
    correlationId: string
  }
}

export const correlationIdPlugin = fp(async (app: FastifyInstance) => {
  app.decorateRequest('correlationId', '')

  app.addHook('onRequest', async (req: FastifyRequest, reply: FastifyReply) => {
    req.correlationId =
      (req.headers['x-correlation-id'] as string | undefined) ?? randomUUID()
    reply.header('x-correlation-id', req.correlationId)
  })
})
