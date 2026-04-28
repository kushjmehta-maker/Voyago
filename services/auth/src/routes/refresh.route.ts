import { z } from 'zod'
import { AppError } from '@voyago/shared-types'
import type { Db } from '@voyago/db'
import type { AuthEnv } from '../env.js'
import { rotateSession } from '../session.js'
import { getUser, getEntitlements } from '../user.js'
import { signAccess } from '../jwt.js'
import type { FastifyInstance } from 'fastify'

const BodySchema = z.object({
  refresh: z.string().min(1),
})

export function registerRefreshRoute(app: FastifyInstance, deps: { db: Db; env: AuthEnv }): void {
  app.post('/v1/auth/refresh', async (req, reply) => {
    const result = BodySchema.safeParse(req.body)
    if (!result.success) {
      throw new AppError('validation.invalid', 400, 'Invalid request body.')
    }
    const { refresh } = result.data

    const { newSession, newRefreshToken, userId } = await rotateSession(deps.db, {
      refreshToken: refresh,
      userAgent: req.headers['user-agent'],
      ip: req.ip,
      refreshTtlSeconds: deps.env.JWT_REFRESH_TTL_SECONDS,
    })

    const user = await getUser(deps.db, userId)
    if (!user) {
      throw new AppError('auth.user.not_found', 404, 'User not found.')
    }

    const access = await signAccess({ sub: userId, plan: user.plan, sid: newSession.id }, deps.env)
    const accessExpiresAt = new Date(Date.now() + deps.env.JWT_ACCESS_TTL_SECONDS * 1000)

    return reply.status(200).send({
      data: {
        user: {
          id: user.id,
          plan: user.plan,
          entitlements: getEntitlements(user.plan),
        },
        tokens: {
          access,
          accessExpiresAt: accessExpiresAt.toISOString(),
          refresh: newRefreshToken,
          refreshExpiresAt: newSession.expiresAt.toISOString(),
        },
      },
    })
  })
}
