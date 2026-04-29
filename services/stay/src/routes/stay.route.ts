import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { Db } from '@voyago/db'
import { AppError } from '@voyago/shared-types'
import { fetchAndRankStays, getStaysForTrip, recordAffiliateEvent } from '../stay.service.js'
import type { AuthModule } from '@voyago/auth-service'
import '@voyago/auth-service'

const ParamsSchema = z.object({ tripId: z.string().uuid() })
const ClickParamsSchema = z.object({ tripId: z.string().uuid(), stayId: z.string().uuid() })

async function getOwnershipAndVibes(
  db: Db,
  tripId: string,
  userId: string,
): Promise<{ userVibes: string[]; isPaidUser: boolean }> {
  const rows = await db.execute<{
    owner_id: string
    plan: string
    vibes: string[] | null
  }>(
    `SELECT t.user_id AS owner_id, u.plan, pp.vibes
     FROM trips t
     JOIN users u ON u.id = t.user_id
     LEFT JOIN personalization_profiles pp ON pp.user_id = t.user_id
     WHERE t.id = '${tripId}' LIMIT 1`,
  )
  const row = rows[0]
  if (!row) throw new AppError('trip.not_found', 404, 'Trip not found.')
  if (row.owner_id !== userId) throw new AppError('trip.not_found', 404, 'Trip not found.')
  return {
    userVibes: Array.isArray(row.vibes) ? row.vibes : [],
    isPaidUser: row.plan !== 'free',
  }
}

export async function registerStayRoutes(
  app: FastifyInstance,
  db: Db,
  auth: AuthModule,
): Promise<void> {
  // GET /v1/trips/:tripId/stays — returns ranked stays (fetches fresh if none cached)
  app.get('/v1/trips/:tripId/stays', { preHandler: [auth.requireUser] }, async (req, reply) => {
    const p = ParamsSchema.parse(req.params)
    const userId = req.user!.id
    const { userVibes, isPaidUser } = await getOwnershipAndVibes(db, p.tripId, userId)

    let existing = await getStaysForTrip(db, p.tripId)
    if (existing.length === 0) {
      await fetchAndRankStays(db, p.tripId, userVibes, isPaidUser)
      existing = await getStaysForTrip(db, p.tripId)
    }

    return reply.send({ data: existing })
  })

  // POST /v1/trips/:tripId/stays/:stayId/click — record affiliate click
  app.post(
    '/v1/trips/:tripId/stays/:stayId/click',
    { preHandler: [auth.requireUser] },
    async (req, reply) => {
      const p = ClickParamsSchema.parse(req.params)
      const userId = req.user!.id

      // Verify ownership
      await getOwnershipAndVibes(db, p.tripId, userId)

      const { trackingId } = await recordAffiliateEvent(db, userId, p.tripId, p.stayId, 'click')

      // Look up the stay to get its affiliateUrl
      const stayRows = await db.execute<{ affiliate_url: string }>(
        `SELECT affiliate_url FROM stays WHERE id = '${p.stayId}' AND trip_id = '${p.tripId}' LIMIT 1`,
      )
      const stayRow = stayRows[0]
      if (!stayRow) throw new AppError('stay.not_found', 404, 'Stay not found.')

      return reply.send({ data: { trackingId, redirectUrl: stayRow.affiliate_url } })
    },
  )
}
