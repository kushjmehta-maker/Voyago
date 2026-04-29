import { z } from 'zod'
import type { FastifyInstance } from 'fastify'
import type { Db } from '@voyago/db'
import { trips, tripItems, tripDays, places } from '@voyago/db'
import { eq, and, asc, isNotNull } from 'drizzle-orm'
import { AppError } from '@voyago/shared-types'
import type { AuthModule } from '@voyago/auth-service'
import '@voyago/auth-service' // side-effect: augments FastifyRequest with .user
import { optimizeDay } from '../optimize.js'
import type { RoutePoint, TravelMode } from '../types.js'

const ParamsSchema = z.object({
  tripId: z.string().uuid(),
})

const BodySchema = z.object({
  mode: z.enum(['scooter', 'drive', 'walk']).optional(),
})

export function registerOptimizeRoute(
  app: FastifyInstance,
  deps: { db: Db; auth: AuthModule; mapboxToken?: string; defaultMode: TravelMode },
): void {
  // POST /v1/trips/:tripId/optimize
  app.post(
    '/v1/trips/:tripId/optimize',
    { preHandler: [deps.auth.requireUser] },
    async (req, reply) => {
      const userId = req.user!.id

      // Free users are locked out
      if (req.user!.plan === 'free') {
        throw new AppError(
          'plan.feature_locked',
          403,
          'Route optimization is available on paid plans.',
        )
      }

      const parsedParams = ParamsSchema.safeParse(req.params)
      if (!parsedParams.success) {
        throw new AppError('validation.invalid', 400, 'Invalid trip ID.')
      }
      const { tripId } = parsedParams.data

      const parsedBody = BodySchema.safeParse(req.body ?? {})
      if (!parsedBody.success) {
        throw new AppError(
          'validation.invalid',
          400,
          parsedBody.error.errors[0]?.message ?? 'Validation error.',
        )
      }
      const mode: TravelMode = parsedBody.data.mode ?? deps.defaultMode

      // Verify trip ownership
      const [trip] = await deps.db
        .select({ id: trips.id, ownerId: trips.ownerId })
        .from(trips)
        .where(and(eq(trips.id, tripId), eq(trips.ownerId, userId)))
        .limit(1)

      if (!trip) {
        throw new AppError('trip.not_found', 404, 'Trip not found.')
      }

      // Load all trip items joined with trip_days and places, ordered by (day_index, position)
      // Only include items that have a placeId with a matching place entry (need lat/lng)
      const rows = await deps.db
        .select({
          id: tripItems.id,
          dayIndex: tripDays.dayIndex,
          position: tripItems.position,
          title: tripItems.title,
          startAt: tripItems.startAt,
          durationMinutes: tripItems.durationMinutes,
          lat: places.lat,
          lng: places.lng,
        })
        .from(tripItems)
        .leftJoin(tripDays, eq(tripItems.dayId, tripDays.id))
        .innerJoin(places, eq(tripItems.placeId, places.id))
        .where(and(eq(tripItems.tripId, tripId), isNotNull(tripItems.placeId)))
        .orderBy(asc(tripDays.dayIndex), asc(tripItems.position))

      if (rows.length === 0) {
        return reply.send({ data: { daysOptimized: 0 } })
      }

      // Group by dayIndex (null dayIndex items treated as day 0)
      const dayMap = new Map<number, RoutePoint[]>()

      for (const row of rows) {
        const dayIndex = row.dayIndex ?? 0
        let dayItems = dayMap.get(dayIndex)
        if (!dayItems) {
          dayItems = []
          dayMap.set(dayIndex, dayItems)
        }
        dayItems.push({
          id: row.id,
          lat: row.lat,
          lng: row.lng,
          title: row.title,
          startAt: row.startAt ?? null,
          durationMinutes: row.durationMinutes ?? null,
        })
      }

      let daysOptimized = 0

      for (const [, dayItems] of dayMap) {
        if (dayItems.length > 0) {
          await optimizeDay(deps.db, dayItems, mode, deps.mapboxToken)
          daysOptimized++
        }
      }

      return reply.send({ data: { daysOptimized } })
    },
  )
}
