import type { FastifyInstance } from 'fastify'
import type { Db } from '@voyago/db'
import type { RedisOptions } from '@voyago/queue'
import { startAiExtractionWorker } from './extraction-worker.js'

export interface AiExtractionModuleDeps {
  db: Db
  redisUrl: string
  aiWorkerUrl: string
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

export function registerAiExtractionModule(
  app: FastifyInstance,
  deps: AiExtractionModuleDeps,
): void {
  const redisConnection = parseRedisUrl(deps.redisUrl)
  try {
    startAiExtractionWorker(deps.db, redisConnection, deps.aiWorkerUrl)
  } catch {
    app.log.warn('ai-extraction worker failed to start — Redis may be unavailable')
  }
}

export type { AiExtractionJobData } from './types.js'
