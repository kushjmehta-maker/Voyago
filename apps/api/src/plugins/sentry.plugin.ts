import fp from 'fastify-plugin'
import type { FastifyInstance } from 'fastify'

export const sentryPlugin = fp(async (app: FastifyInstance) => {
  const dsn = process.env['SENTRY_DSN']
  if (!dsn) {
    app.log.warn('SENTRY_DSN not set — Sentry disabled')
    return
  }

  // Lazy-import Sentry only if DSN is set to avoid startup cost in dev
  const Sentry = await import('@sentry/node')
  Sentry.init({
    dsn,
    environment: process.env['NODE_ENV'] ?? 'development',
    tracesSampleRate: process.env['NODE_ENV'] === 'production' ? 0.1 : 1.0,
  })

  app.addHook('onError', async (_req, _reply, error) => {
    Sentry.captureException(error)
  })
})
