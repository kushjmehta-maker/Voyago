import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify'
import fp from 'fastify-plugin'
import { AppError } from '@voyago/shared-types'

export const errorHandlerPlugin = fp(async (app: FastifyInstance) => {
  app.setErrorHandler(async (error: Error, req: FastifyRequest, reply: FastifyReply) => {
    const meta = { requestId: req.correlationId }

    if (error instanceof AppError) {
      return reply.status(error.httpStatus).send({
        error: { code: error.code, message: error.userMessage },
        meta,
      })
    }

    // Fastify validation errors
    if ('validation' in error && error.validation) {
      return reply.status(400).send({
        error: { code: 'validation.failed', message: 'Request validation failed.' },
        meta,
      })
    }

    // Rate limit errors from @fastify/rate-limit
    if (reply.statusCode === 429) {
      return reply.send({
        error: { code: 'rate_limit.exceeded', message: 'Too many requests.' },
        meta,
      })
    }

    app.logger.error(
      { correlationId: req.correlationId, err: { message: error.message, name: error.name } },
      'unhandled error',
    )

    return reply.status(500).send({
      error: { code: 'internal.unexpected', message: 'An unexpected error occurred.' },
      meta,
    })
  })
})
