import type { FastifyInstance } from 'fastify'
import type { Db } from '@voyago/db'
import type { AuthModule } from '@voyago/auth-service'
import type { RedisOptions } from '@voyago/queue'
import { registerMediaRoutes } from './routes/media.route.js'
import { startMediaIngestWorker } from './ingest-worker.js'

export interface MediaModuleDeps {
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

export function registerMediaModule(app: FastifyInstance, deps: MediaModuleDeps): void {
  const redisConnection = parseRedisUrl(deps.redisUrl)

  registerMediaRoutes(app, { db: deps.db, auth: deps.auth, redisConnection })

  // Start ingest worker in-process (same deployment unit as API)
  try {
    startMediaIngestWorker(deps.db, redisConnection)
  } catch {
    app.log.warn('media ingest worker failed to start — Redis may be unavailable')
  }
}

export type { MediaDTO } from './types.js'
