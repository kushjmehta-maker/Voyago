import { z } from 'zod'
import type { FastifyInstance } from 'fastify'
import type { Db } from '@voyago/db'
import { AppError } from '@voyago/shared-types'
import type { AuthModule } from '@voyago/auth-service'
import '@voyago/auth-service' // side-effect: augments FastifyRequest with .user
import { recordSignal } from '../signal-recorder.js'
import { getOrCreateProfile } from '../profile.repo.js'

const RecordSignalSchema = z.object({
  placeId: z.string().uuid().optional().nullable(),
  category: z.string().max(80).optional().nullable(),
  vibes: z.array(z.string().max(50)).max(10).default([]),
  signalType: z.enum(['view', 'save', 'remove', 'click', 'book_started', 'book_completed']),
  tripId: z.string().uuid().optional().nullable(),
})

export function registerSignalRoutes(
  app: FastifyInstance,
  deps: { db: Db; auth: AuthModule },
): void {
  // POST /v1/me/signals
  app.post('/v1/me/signals', { preHandler: [deps.auth.requireUser] }, async (req, reply) => {
    const userId = req.user!.id

    const parsed = RecordSignalSchema.safeParse(req.body)
    if (!parsed.success) {
      throw new AppError(
        'validation.invalid',
        400,
        parsed.error.errors[0]?.message ?? 'Validation error.',
      )
    }

    const { placeId, category, vibes, signalType, tripId } = parsed.data
    await recordSignal(deps.db, userId, {
      placeId: placeId ?? null,
      category: category ?? null,
      vibes,
      signalType,
      tripId: tripId ?? null,
    })
    return reply.status(204).send()
  })

  // GET /v1/me/profile
  app.get('/v1/me/profile', { preHandler: [deps.auth.requireUser] }, async (req, reply) => {
    const userId = req.user!.id
    const profile = await getOrCreateProfile(deps.db, userId)
    return reply.send({ data: profile })
  })
}
