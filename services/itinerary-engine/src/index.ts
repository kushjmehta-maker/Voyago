import type { FastifyInstance } from 'fastify'
import type { Db } from '@voyago/db'
import type { AuthModule } from '@voyago/auth-service'
import type { RedisOptions } from '@voyago/queue'
import { registerGenerateRoutes } from './routes/generate.route.js'
import { startItineraryWorker } from './itinerary-worker.js'

export interface ItineraryModuleDeps {
  db: Db
  auth: AuthModule
  redisUrl: string
}

function parseRedisUrl(url: string): RedisOptions {
  const u = new URL(url)
  return {
    host: u.hostname,
    port: u.port ? parseInt(u.port, 10) : 6379,
    ...(u.password ? { password: decodeURIComponent(u.password) } : {}),
    ...(u.pathname && u.pathname !== '/' ? { db: parseInt(u.pathname.slice(1), 10) } : {}),
  }
}

export function registerItineraryModule(app: FastifyInstance, deps: ItineraryModuleDeps): void {
  const redisConnection = parseRedisUrl(deps.redisUrl)

  registerGenerateRoutes(app, { db: deps.db, auth: deps.auth, redisConnection })

  try {
    startItineraryWorker(deps.db, redisConnection)
  } catch {
    app.log.warn('itinerary-engine worker failed to start — Redis may be unavailable')
  }
}

export type { ItineraryJobData, PlaceForTrip } from './types.js'
