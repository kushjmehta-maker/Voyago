import { AppError } from '@voyago/shared-types'
import type { Db } from '@voyago/db'
import { listActiveSessions, revokeSessionById } from '../session.js'
import type { FastifyInstance } from 'fastify'

export function registerMeSessionsRoutes(
  app: FastifyInstance,
  deps: { db: Db; requireUser: import('fastify').preHandlerHookHandler },
): void {
  app.get('/v1/me/sessions', { preHandler: deps.requireUser }, async (req, reply) => {
    const user = req.user!
    const sessions = await listActiveSessions(deps.db, user.id)
    return reply.status(200).send({
      data: sessions.map((s) => ({
        id: s.id,
        deviceId: s.deviceId ?? null,
        userAgent: s.userAgent ?? null,
        ip: s.ip ?? null,
        createdAt: s.createdAt.toISOString(),
        lastUsedAt: s.lastUsedAt.toISOString(),
        expiresAt: s.expiresAt.toISOString(),
        isCurrent: s.id === user.sessionId,
      })),
    })
  })

  app.delete('/v1/me/sessions/:id', { preHandler: deps.requireUser }, async (req, reply) => {
    const user = req.user!
    const { id } = req.params as { id: string }
    if (id === user.sessionId) {
      throw new AppError(
        'auth.session.cannot_revoke_current',
        400,
        'Cannot revoke current session. Use /v1/auth/logout instead.',
      )
    }
    await revokeSessionById(deps.db, id, user.id)
    return reply.status(200).send({ data: { ok: true } })
  })
}
