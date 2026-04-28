import type { FastifyInstance } from 'fastify'
import type { Db } from '@voyago/db'
import type { AuthModule } from '@voyago/auth-service'
import { findTripForUser, requireTripForUser } from '../trip.repo.js'
import { addDay } from '../day.repo.js'

export function registerTripDayRoutes(
  app: FastifyInstance,
  deps: { db: Db; auth: AuthModule },
): void {
  app.post(
    '/v1/trips/:tripId/days',
    { preHandler: [deps.auth.requireUser] },
    async (req, reply) => {
      const userId = req.user!.id
      const { tripId } = req.params as { tripId: string }

      // Verify the trip belongs to this user
      requireTripForUser(await findTripForUser(deps.db, userId, tripId), tripId)

      const day = await addDay(deps.db, tripId)
      return reply.status(201).send({ data: day })
    },
  )
}
