import fp from 'fastify-plugin'
import type { FastifyInstance } from 'fastify'
import { Queue, QUEUES } from '@voyago/queue'

const DLQ_DEPTH_THRESHOLD = 10
const CHECK_INTERVAL_MS = 60_000

export const dlqMonitorPlugin = fp(async (app: FastifyInstance) => {
  const redisUrl = process.env['REDIS_URL']
  if (!redisUrl) return

  const url = new URL(redisUrl)
  const connection = {
    host: url.hostname,
    port: parseInt(url.port || '6379', 10),
    password: url.password || undefined,
  }

  const queueNames = Object.values(QUEUES)
  const queues = queueNames.map((name) => new Queue(name, { connection }))

  const checkDlq = async () => {
    for (const queue of queues) {
      const failedCount = await queue.getFailedCount()
      if (failedCount > DLQ_DEPTH_THRESHOLD) {
        app.log.error(
          { queue: queue.name, failedCount },
          `DLQ depth exceeded threshold of ${DLQ_DEPTH_THRESHOLD}`,
        )
        // In production: send BetterStack alert here
        // await fetch(process.env['BETTERSTACK_WEBHOOK_URL'] ?? '', { method: 'POST', ... })
      }
    }
  }

  const interval = setInterval(checkDlq, CHECK_INTERVAL_MS)

  app.addHook('onClose', async () => {
    clearInterval(interval)
    await Promise.all(queues.map((q) => q.close()))
  })
})
