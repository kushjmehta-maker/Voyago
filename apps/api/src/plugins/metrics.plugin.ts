import fp from 'fastify-plugin'
import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify'

// Lightweight prometheus-style metrics without adding prom-client as dep.
// In production wire in prom-client properly.
interface Counter {
  inc(labels?: Record<string, string>): void
  value: number
}

function makeCounter(): Counter {
  let count = 0
  return {
    inc() {
      count++
    },
    get value() {
      return count
    },
  }
}

const httpRequestsTotal = makeCounter()
const httpRequestDurationBuckets = [50, 100, 250, 500, 1000, 2500, 5000]
const durationBuckets = new Map<number, number>(httpRequestDurationBuckets.map((b) => [b, 0]))

export const metricsPlugin = fp(async (app: FastifyInstance) => {
  app.addHook('onResponse', async (req: FastifyRequest, reply: FastifyReply) => {
    httpRequestsTotal.inc()
    const duration = reply.elapsedTime
    for (const bucket of httpRequestDurationBuckets) {
      if (duration <= bucket) {
        durationBuckets.set(bucket, (durationBuckets.get(bucket) ?? 0) + 1)
        break
      }
    }
  })

  app.get('/metrics', async (_req, reply) => {
    const lines: string[] = [
      `# HELP http_requests_total Total HTTP requests`,
      `# TYPE http_requests_total counter`,
      `http_requests_total ${httpRequestsTotal.value}`,
      ``,
      `# HELP http_request_duration_ms_bucket HTTP request duration histogram`,
      `# TYPE http_request_duration_ms_bucket histogram`,
    ]
    for (const [bucket, count] of durationBuckets) {
      lines.push(`http_request_duration_ms_bucket{le="${bucket}"} ${count}`)
    }
    return reply.type('text/plain').send(lines.join('\n'))
  })
})
