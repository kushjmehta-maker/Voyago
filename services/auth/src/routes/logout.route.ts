import { z } from 'zod'
import { AppError } from '@voyago/shared-types'
import type { Db } from '@voyago/db'
import { revokeSession } from '../session.js'
import type { FastifyInstance } from 'fastify'

const BodySchema = z.object({
  refresh: z.string().min(1),
})

export function registerLogoutRoute(app: FastifyInstance, deps: { db: Db }): void {
  app.post('/v1/auth/logout', async (req, reply) => {
    const result = BodySchema.safeParse(req.body)
    if (!result.success) {
      throw new AppError('validation.invalid', 400, 'Invalid request body.')
    }
    await revokeSession(deps.db, result.data.refresh)
    return reply.status(200).send({ data: { ok: true } })
  })
}
