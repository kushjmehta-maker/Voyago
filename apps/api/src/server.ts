import Fastify from 'fastify'
import { env } from './env.js'
import { createClient } from '@voyago/db'
import { registerAuthModule, parseAuthEnv } from '@voyago/auth-service'
import { registerTripModule } from '@voyago/trip-service'
import { registerMediaModule } from '@voyago/media-service'
import { registerAiExtractionModule } from '@voyago/ai-extraction-service'
import { registerPlaceEnrichmentModule } from '@voyago/place-enrichment-service'
import { registerPersonalizationModule } from '@voyago/personalization-service'
import { registerItineraryModule } from '@voyago/itinerary-engine-service'
import { registerRoutingModule } from '@voyago/routing-service'
import { registerStayModule } from '@voyago/stay-service'
import { registerCollaborationModule } from '@voyago/collaboration-service'
import { registerBookingModule } from '@voyago/booking-service'
import { correlationIdPlugin } from './plugins/correlation-id.plugin.js'
import { loggerPlugin } from './plugins/logger.plugin.js'
import { errorHandlerPlugin } from './plugins/error-handler.plugin.js'
import { rateLimitPlugin } from './plugins/rate-limit.plugin.js'
import { healthPlugin } from './plugins/health.plugin.js'
import { sentryPlugin } from './plugins/sentry.plugin.js'
import { dlqMonitorPlugin } from './plugins/dlq-monitor.plugin.js'
import { metricsPlugin } from './plugins/metrics.plugin.js'

export async function buildApp() {
  const app = Fastify({ logger: false, disableRequestLogging: true })
  const db = createClient(env.DATABASE_URL)
  const authEnv = parseAuthEnv()

  await app.register(correlationIdPlugin)
  await app.register(loggerPlugin)
  await app.register(errorHandlerPlugin)
  await app.register(rateLimitPlugin)
  await app.register(healthPlugin, { db, redisUrl: env.REDIS_URL })
  await app.register(sentryPlugin)
  await app.register(dlqMonitorPlugin)
  await app.register(metricsPlugin)

  const authModule = registerAuthModule(app, { db, env: authEnv })
  registerTripModule(app, { db, auth: authModule })
  registerMediaModule(app, { db, auth: authModule, redisUrl: env.REDIS_URL })
  registerAiExtractionModule(app, { db, redisUrl: env.REDIS_URL, aiWorkerUrl: env.AI_WORKER_URL })
  registerPlaceEnrichmentModule(app, { db, redisUrl: env.REDIS_URL })
  registerPersonalizationModule(app, { db, auth: authModule })
  registerItineraryModule(app, { db, auth: authModule, redisUrl: env.REDIS_URL })
  registerRoutingModule(app, {
    db,
    auth: authModule,
    ...(env.MAPBOX_ACCESS_TOKEN !== undefined ? { mapboxToken: env.MAPBOX_ACCESS_TOKEN } : {}),
    defaultMode: env.ROUTING_DEFAULT_MODE,
  })
  await registerStayModule(app, { db, auth: authModule })
  await registerCollaborationModule(app, { db, auth: authModule })
  await registerBookingModule(app, { db, auth: authModule })

  return app
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const app = await buildApp()
  await app.listen({ port: env.PORT, host: '0.0.0.0' })
  app.log.info({ port: env.PORT }, 'voyago api up')
}
