import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { Db } from '@voyago/db'
import type { AuthModule } from '@voyago/auth-service'
import '@voyago/auth-service'
import { recordImpression, closeLedgerMonth, getLedger } from '../attribution.service.js'
import { processWebhook } from '../webhook.service.js'
import { checkClickFraud } from '../fraud.service.js'

const ImpressionBody = z.object({
  stayId: z.string().uuid(),
  tripId: z.string().uuid(),
  partner: z.string().min(1),
})

const WebhookBody = z.object({
  partner: z.enum(['booking_com', 'makemytrip', 'agoda', 'getyourguide']),
  eventType: z.string().min(1),
  data: z.record(z.unknown()),
})

const LedgerQuery = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/),
})

export async function registerBookingRoutes(
  app: FastifyInstance,
  db: Db,
  auth: AuthModule,
): Promise<void> {
  // POST /v1/affiliate/impression — record stay card impression
  app.post('/v1/affiliate/impression', { preHandler: [auth.requireUser] }, async (req, reply) => {
    const body = ImpressionBody.parse(req.body)
    const userId = req.user!.id
    await recordImpression(db, userId, body.tripId, body.stayId, body.partner)
    return reply.code(204).send()
  })

  // POST /v1/webhooks/:partner — receive partner conversion webhooks
  app.post('/v1/webhooks/:partner', async (req, reply) => {
    // Note: no auth — partner webhooks use IP allowlist + signature (production)
    const body = WebhookBody.parse(req.body)

    // Fraud check
    const ip = req.ip ?? '0.0.0.0'
    const fraud = checkClickFraud({ userId: 'webhook', ip, timestamp: Date.now() })
    if (fraud.flagged) {
      app.log.warn({ ip, reason: fraud.reason }, 'webhook fraud flag')
    }

    await processWebhook(db, body)
    return reply.send({ data: { ok: true } })
  })

  // GET /v1/admin/affiliate/ledger?month=YYYY-MM — admin ledger
  app.get('/v1/admin/affiliate/ledger', { preHandler: [auth.requireUser] }, async (req, reply) => {
    const { month } = LedgerQuery.parse(req.query)
    const ledger = await getLedger(db, month)
    return reply.send({ data: ledger })
  })

  // POST /v1/admin/affiliate/ledger/close — close month
  app.post(
    '/v1/admin/affiliate/ledger/close',
    { preHandler: [auth.requireUser] },
    async (req, reply) => {
      const { month } = LedgerQuery.parse(req.body)
      const entries = await closeLedgerMonth(db, month)
      return reply.send({ data: entries })
    },
  )
}
