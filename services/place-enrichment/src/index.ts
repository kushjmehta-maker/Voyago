import type { FastifyInstance } from 'fastify'
import type { Db } from '@voyago/db'
import type { RedisOptions } from '@voyago/queue'
import { registerPlaceRoutes } from './routes/place.route.js'
import { startPlaceEnrichmentWorker } from './enrichment-worker.js'

export interface PlaceEnrichmentModuleDeps {
  db: Db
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

export function registerPlaceEnrichmentModule(
  app: FastifyInstance,
  deps: PlaceEnrichmentModuleDeps,
): void {
  registerPlaceRoutes(app, { db: deps.db })

  const redisConnection = parseRedisUrl(deps.redisUrl)
  try {
    startPlaceEnrichmentWorker(deps.db, redisConnection)
  } catch {
    app.log.warn('place-enrichment worker failed to start — Redis may be unavailable')
  }
}

export type { PlaceEnrichmentJobData, PlaceDTO, ExtractionCandidate } from './types.js'
