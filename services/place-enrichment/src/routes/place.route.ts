import { z } from 'zod'
import type { FastifyInstance } from 'fastify'
import type { Db } from '@voyago/db'
import { AppError } from '@voyago/shared-types'
import { findById, searchPlaces } from '../place.repo.js'

const SearchQuerySchema = z.object({
  q: z.string().min(1).max(200),
  near: z
    .string()
    .regex(/^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/, 'near must be "lat,lng"')
    .optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})

export function registerPlaceRoutes(app: FastifyInstance, deps: { db: Db }): void {
  // GET /v1/places/search?q=&near=&limit=
  app.get('/v1/places/search', async (req, reply) => {
    const parsed = SearchQuerySchema.safeParse(req.query)
    if (!parsed.success) {
      throw new AppError(
        'validation.invalid',
        400,
        parsed.error.errors[0]?.message ?? 'Validation error.',
      )
    }

    const { q, limit } = parsed.data
    const results = await searchPlaces(deps.db, q, limit)
    return reply.send({ data: results })
  })

  // GET /v1/places/:placeId
  app.get('/v1/places/:placeId', async (req, reply) => {
    const { placeId } = req.params as { placeId: string }
    const place = await findById(deps.db, placeId)
    if (!place) {
      throw new AppError('place.not_found', 404, 'Place not found.')
    }
    return reply.send({ data: place })
  })
}
