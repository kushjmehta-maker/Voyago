import type { FastifyInstance } from 'fastify'
import type { Db } from '@voyago/db'
import type { AuthModule } from '@voyago/auth-service'
import { advanceTripState } from '../trip.repo.js'

export function registerTripActionRoutes(
  app: FastifyInstance,
  deps: { db: Db; auth: AuthModule },
): void {
  app.post(
    '/v1/trips/:tripId/archive',
    { preHandler: [deps.auth.requireUser] },
    async (req, reply) => {
      const userId = req.user!.id
      const { tripId } = req.params as { tripId: string }
      const trip = await advanceTripState(deps.db, userId, tripId, 'archived')
      return reply.send({ data: trip })
    },
  )
}
