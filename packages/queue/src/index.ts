import { Queue, Worker } from 'bullmq'
import type { RedisOptions } from 'ioredis'
import type { Processor } from 'bullmq'

export { Queue, Worker }
export type { RedisOptions, Processor }

export const QUEUES = {
  MEDIA_INGEST: 'media-ingest',
  AI_EXTRACTION: 'ai-extraction',
  PLACE_ENRICHMENT: 'place-enrichment',
  ROUTING: 'routing',
  NOTIFICATION: 'notification',
  TRIP_ITINERARY_REBUILD: 'trip-itinerary-rebuild',
} as const

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES]

export function createQueue(name: QueueName, connection: RedisOptions): Queue {
  return new Queue(name, { connection })
}

export function createWorker<T = unknown, R = unknown>(
  name: QueueName,
  processor: Processor<T, R>,
  connection: RedisOptions,
): Worker<T, R> {
  return new Worker<T, R>(name, processor, { connection })
}
