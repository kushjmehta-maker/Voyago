import { Queue, Worker } from 'bullmq'
import type { RedisOptions } from 'ioredis'

export type { Queue, Worker }

export const QUEUES = {
  MEDIA_INGEST: 'media-ingest',
  AI_EXTRACTION: 'ai-extraction',
  PLACE_ENRICHMENT: 'place-enrichment',
  ROUTING: 'routing',
  NOTIFICATION: 'notification',
} as const

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES]

export function createQueue(name: QueueName, connection: RedisOptions): Queue {
  return new Queue(name, { connection })
}
