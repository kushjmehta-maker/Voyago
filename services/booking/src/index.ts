import type { FastifyInstance } from 'fastify'
import type { Db } from '@voyago/db'
import type { AuthModule } from '@voyago/auth-service'
import { registerBookingRoutes } from './routes/booking.route.js'

export { recordImpression, closeLedgerMonth, getLedger } from './attribution.service.js'
export { processWebhook } from './webhook.service.js'
export { checkClickFraud } from './fraud.service.js'

export async function registerBookingModule(
  app: FastifyInstance,
  opts: { db: Db; auth: AuthModule },
): Promise<void> {
  await registerBookingRoutes(app, opts.db, opts.auth)
}
