import { z } from 'zod'
import type { FastifyInstance } from 'fastify'
import type { Db } from '@voyago/db'
import { trips } from '@voyago/db'
import { eq } from 'drizzle-orm'
import { AppError } from '@voyago/shared-types'
import type { AuthModule } from '@voyago/auth-service'
import '@voyago/auth-service' // side-effect: augments FastifyRequest with .user
import { createQueue, QUEUES } from '@voyago/queue'
import type { RedisOptions } from '@voyago/queue'
import type { ItineraryJobData } from '../types.js'

const ParamsSchema = z.object({
  tripId: z.string().uuid(),
})

export function registerGenerateRoutes(
  app: FastifyInstance,
  deps: { db: Db; auth: AuthModule; redisConnection: RedisOptions },
): void {
  const itineraryQueue = createQueue(QUEUES.TRIP_ITINERARY_REBUILD, deps.redisConnection)

  // POST /v1/trips/:tripId/generate
  app.post(
    '/v1/trips/:tripId/generate',
    { preHandler: [deps.auth.requireUser] },
    async (req, reply) => {
      const userId = req.user!.id

      const parsed = ParamsSchema.safeParse(req.params)
      if (!parsed.success) {
        throw new AppError('validation.invalid', 400, 'Invalid trip ID.')
      }
      const { tripId } = parsed.data

      // Ownership check
      const [trip] = await deps.db
        .select({ id: trips.id, ownerId: trips.ownerId, state: trips.state })
        .from(trips)
        .where(eq(trips.id, tripId))
        .limit(1)

      if (!trip) {
        throw new AppError('trip.not_found', 404, 'Trip not found.')
      }
      if (trip.ownerId !== userId) {
        throw new AppError('trip.forbidden', 403, 'You do not own this trip.')
      }

      const jobId = `itinerary:${tripId}`
      await itineraryQueue.add('build', { tripId } satisfies ItineraryJobData, {
        jobId,
        attempts: 3,
        backoff: { type: 'exponential', delay: 5_000 },
      })

      return reply.status(202).send({ data: { tripId, status: 'queued' } })
    },
  )

  // GET /v1/trips/:tripId/status
  app.get(
    '/v1/trips/:tripId/status',
    { preHandler: [deps.auth.requireUser] },
    async (req, reply) => {
      const userId = req.user!.id

      const parsed = ParamsSchema.safeParse(req.params)
      if (!parsed.success) {
        throw new AppError('validation.invalid', 400, 'Invalid trip ID.')
      }
      const { tripId } = parsed.data

      const [trip] = await deps.db
        .select({ id: trips.id, ownerId: trips.ownerId, state: trips.state })
        .from(trips)
        .where(eq(trips.id, tripId))
        .limit(1)

      if (!trip) {
        throw new AppError('trip.not_found', 404, 'Trip not found.')
      }
      if (trip.ownerId !== userId) {
        throw new AppError('trip.forbidden', 403, 'You do not own this trip.')
      }

      return reply.send({ data: { tripId: trip.id, state: trip.state } })
    },
  )
}
