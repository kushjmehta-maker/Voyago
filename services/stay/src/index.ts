import type { FastifyInstance } from 'fastify'
import type { Db } from '@voyago/db'
import type { AuthModule } from '@voyago/auth-service'
import { registerStayRoutes } from './routes/stay.route.js'

export { fetchAndRankStays, getStaysForTrip, recordAffiliateEvent } from './stay.service.js'
export { rankStay } from './ranker.js'

export async function registerStayModule(
  app: FastifyInstance,
  opts: { db: Db; auth: AuthModule },
): Promise<void> {
  await registerStayRoutes(app, opts.db, opts.auth)
}
