import { z } from 'zod'
import type { FastifyInstance } from 'fastify'
import type { Db } from '@voyago/db'
import { AppError } from '@voyago/shared-types'
import type { AuthModule } from '@voyago/auth-service'
import { createTrip, listTrips } from '../trip.repo.js'
import type { TripState } from '../types.js'

const CreateTripSchema = z
  .object({
    title: z.string().max(120).optional(),
    destination: z.string().max(120).optional(),
    startDate: z.string().date().optional(),
    endDate: z.string().date().optional(),
    pace: z.enum(['relaxed', 'balanced', 'packed']).optional(),
    vibes: z.array(z.string()).max(6).optional(),
    budgetTier: z.enum(['backpacker', 'comfortable', 'premium', 'luxury']).optional(),
  })
  .refine((d) => !d.startDate || !d.endDate || d.endDate >= d.startDate, {
    message: 'endDate must be >= startDate',
  })

const ListTripsQuerySchema = z.object({
  state: z
    .enum(['draft', 'processing', 'ready', 'editing', 'optimizing', 'locked', 'archived', 'failed'])
    .optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
})

export function registerTripsRoutes(
  app: FastifyInstance,
  deps: { db: Db; auth: AuthModule },
): void {
  app.post('/v1/trips', { preHandler: [deps.auth.requireUser] }, async (req, reply) => {
    const userId = req.user!.id

    const parsed = CreateTripSchema.safeParse(req.body)
    if (!parsed.success) {
      throw new AppError(
        'validation.invalid',
        400,
        parsed.error.errors[0]?.message ?? 'Validation error.',
      )
    }

    await deps.auth.assertCanCreateTrip(userId)

    const trip = await createTrip(deps.db, userId, parsed.data)
    return reply.status(201).send({ data: trip })
  })

  app.get('/v1/trips', { preHandler: [deps.auth.requireUser] }, async (req, reply) => {
    const userId = req.user!.id

    const parsed = ListTripsQuerySchema.safeParse(req.query)
    if (!parsed.success) {
      throw new AppError('validation.invalid', 400, 'Invalid query parameters.')
    }

    const result = await listTrips(deps.db, userId, {
      cursor: parsed.data.cursor,
      limit: parsed.data.limit,
      state: parsed.data.state as TripState | undefined,
    })

    return reply.send({ data: result.items, meta: { nextCursor: result.nextCursor } })
  })
}
