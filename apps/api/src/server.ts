import Fastify from 'fastify'
import { env } from './env.js'
import { correlationIdPlugin } from './plugins/correlation-id.plugin.js'
import { loggerPlugin } from './plugins/logger.plugin.js'
import { errorHandlerPlugin } from './plugins/error-handler.plugin.js'
import { rateLimitPlugin } from './plugins/rate-limit.plugin.js'
import { healthPlugin } from './plugins/health.plugin.js'

export async function buildApp() {
  const app = Fastify({ logger: false, disableRequestLogging: true })
  await app.register(correlationIdPlugin)
  await app.register(loggerPlugin)
  await app.register(errorHandlerPlugin)
  await app.register(rateLimitPlugin)
  await app.register(healthPlugin)
  return app
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const app = await buildApp()
  await app.listen({ port: env.PORT, host: '0.0.0.0' })
  app.log.info({ port: env.PORT }, 'voyago api up')
}
