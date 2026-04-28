import { z } from 'zod'
import type { FastifyInstance } from 'fastify'
import type { Db } from '@voyago/db'
import { AppError } from '@voyago/shared-types'
import type { AuthModule } from '@voyago/auth-service'
import { findTripForUser, requireTripForUser } from '../trip.repo.js'
import { addItem, patchItem, deleteItem } from '../item.repo.js'

const AddItemSchema = z.object({
  dayId: z.string().uuid(),
  kind: z.enum(['place', 'meal', 'stay', 'transit', 'note', 'custom']),
  title: z.string().min(1).max(200),
  startAt: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .optional(),
  endAt: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .optional(),
  notes: z.string().max(2000).optional(),
  pinned: z.boolean().default(false),
})

const PatchItemSchema = z.object({
  dayId: z.string().uuid().nullable().optional(),
  position: z.number().int().min(0).optional(),
  title: z.string().min(1).max(200).optional(),
  startAt: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .nullable()
    .optional(),
  endAt: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .nullable()
    .optional(),
  notes: z.string().max(2000).nullable().optional(),
  pinned: z.boolean().optional(),
})

export function registerTripItemRoutes(
  app: FastifyInstance,
  deps: { db: Db; auth: AuthModule },
): void {
  app.post(
    '/v1/trips/:tripId/items',
    { preHandler: [deps.auth.requireUser] },
    async (req, reply) => {
      const userId = req.user!.id
      const { tripId } = req.params as { tripId: string }

      requireTripForUser(await findTripForUser(deps.db, userId, tripId), tripId)

      const parsed = AddItemSchema.safeParse(req.body)
      if (!parsed.success) {
        throw new AppError(
          'validation.invalid',
          400,
          parsed.error.errors[0]?.message ?? 'Validation error.',
        )
      }

      const item = await addItem(deps.db, tripId, parsed.data)
      return reply.status(201).send({ data: item })
    },
  )

  app.patch(
    '/v1/trips/:tripId/items/:itemId',
    { preHandler: [deps.auth.requireUser] },
    async (req, reply) => {
      const userId = req.user!.id
      const { tripId, itemId } = req.params as { tripId: string; itemId: string }

      requireTripForUser(await findTripForUser(deps.db, userId, tripId), tripId)

      const parsed = PatchItemSchema.safeParse(req.body)
      if (!parsed.success) {
        throw new AppError(
          'validation.invalid',
          400,
          parsed.error.errors[0]?.message ?? 'Validation error.',
        )
      }

      const item = await patchItem(deps.db, tripId, itemId, parsed.data)
      return reply.send({ data: item })
    },
  )

  app.delete(
    '/v1/trips/:tripId/items/:itemId',
    { preHandler: [deps.auth.requireUser] },
    async (req, reply) => {
      const userId = req.user!.id
      const { tripId, itemId } = req.params as { tripId: string; itemId: string }

      requireTripForUser(await findTripForUser(deps.db, userId, tripId), tripId)

      await deleteItem(deps.db, tripId, itemId)
      return reply.status(204).send()
    },
  )
}
