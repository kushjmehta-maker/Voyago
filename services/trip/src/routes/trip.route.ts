import { z } from 'zod'
import type { FastifyInstance } from 'fastify'
import type { Db } from '@voyago/db'
import { AppError } from '@voyago/shared-types'
import type { AuthModule } from '@voyago/auth-service'
import { getTripWithDays, patchTrip, softDeleteTrip } from '../trip.repo.js'

const PatchTripSchema = z
  .object({
    title: z.string().max(120).optional(),
    destination: z.string().max(120).nullable().optional(),
    startDate: z.string().date().nullable().optional(),
    endDate: z.string().date().nullable().optional(),
    pace: z.enum(['relaxed', 'balanced', 'packed']).optional(),
    vibes: z.array(z.string()).max(6).optional(),
    budgetTier: z.enum(['backpacker', 'comfortable', 'premium', 'luxury']).optional(),
  })
  .refine(
    (d) => {
      if (d.startDate && d.endDate) return d.endDate >= d.startDate
      return true
    },
    { message: 'endDate must be >= startDate' },
  )

export function registerTripRoutes(app: FastifyInstance, deps: { db: Db; auth: AuthModule }): void {
  app.get('/v1/trips/:tripId', { preHandler: [deps.auth.requireUser] }, async (req, reply) => {
    const userId = req.user!.id
    const { tripId } = req.params as { tripId: string }
    const trip = await getTripWithDays(deps.db, userId, tripId)
    return reply.send({ data: trip })
  })

  app.patch('/v1/trips/:tripId', { preHandler: [deps.auth.requireUser] }, async (req, reply) => {
    const userId = req.user!.id
    const { tripId } = req.params as { tripId: string }

    const parsed = PatchTripSchema.safeParse(req.body)
    if (!parsed.success) {
      throw new AppError(
        'validation.invalid',
        400,
        parsed.error.errors[0]?.message ?? 'Validation error.',
      )
    }

    const trip = await patchTrip(deps.db, userId, tripId, parsed.data)
    return reply.send({ data: trip })
  })

  app.delete('/v1/trips/:tripId', { preHandler: [deps.auth.requireUser] }, async (req, reply) => {
    const userId = req.user!.id
    const { tripId } = req.params as { tripId: string }
    await softDeleteTrip(deps.db, userId, tripId)
    return reply.status(204).send()
  })
}
