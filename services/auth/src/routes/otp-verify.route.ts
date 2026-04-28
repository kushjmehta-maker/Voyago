import { z } from 'zod'
import { AppError } from '@voyago/shared-types'
import type { Db } from '@voyago/db'
import type { AuthEnv } from '../env.js'
import { verifyOtp } from '../otp.js'
import { upsertUser, getEntitlements } from '../user.js'
import { createSession } from '../session.js'
import { signAccess } from '../jwt.js'
import type { FastifyInstance } from 'fastify'

const BodySchema = z.object({
  channel: z.enum(['phone', 'email']),
  destination: z.string().min(1),
  code: z.string().regex(/^\d{6}$/, 'Code must be 6 digits'),
  device: z
    .object({
      platform: z.enum(['ios', 'android', 'web']),
      deviceId: z.string().min(1).max(128).optional(),
      expoPushToken: z.string().optional(),
    })
    .optional(),
})

export function registerOtpVerifyRoute(app: FastifyInstance, deps: { db: Db; env: AuthEnv }): void {
  app.post('/v1/auth/otp/verify', async (req, reply) => {
    const result = BodySchema.safeParse(req.body)
    if (!result.success) {
      throw new AppError('validation.invalid', 400, 'Invalid request body.')
    }
    const { channel, destination, code, device } = result.data

    await verifyOtp(deps.db, { channel, destination, code })

    const { user, isNew } = await upsertUser(deps.db, channel, destination)

    const { session, refreshToken } = await createSession(deps.db, {
      userId: user.id,
      deviceId: device?.deviceId,
      userAgent: req.headers['user-agent'],
      ip: req.ip,
      refreshTtlSeconds: deps.env.JWT_REFRESH_TTL_SECONDS,
    })

    const access = await signAccess({ sub: user.id, plan: user.plan, sid: session.id }, deps.env)

    const accessExpiresAt = new Date(Date.now() + deps.env.JWT_ACCESS_TTL_SECONDS * 1000)

    return reply.status(200).send({
      data: {
        user: {
          id: user.id,
          phone: user.phone ?? null,
          email: user.email ?? null,
          plan: user.plan,
          isNew,
          entitlements: getEntitlements(user.plan),
        },
        tokens: {
          access,
          accessExpiresAt: accessExpiresAt.toISOString(),
          refresh: refreshToken,
          refreshExpiresAt: session.expiresAt.toISOString(),
        },
      },
    })
  })
}
