import { z } from 'zod'
import { AppError } from '@voyago/shared-types'
import type { Db } from '@voyago/db'
import type { AuthEnv } from '../env.js'
import { requestOtp } from '../otp.js'
import type { FastifyInstance } from 'fastify'

const BodySchema = z.object({
  channel: z.enum(['phone', 'email']),
  destination: z.string().min(3).max(200),
})

export function registerOtpRequestRoute(
  app: FastifyInstance,
  deps: { db: Db; env: AuthEnv },
): void {
  app.post('/v1/auth/otp/request', async (req, reply) => {
    const result = BodySchema.safeParse(req.body)
    if (!result.success) {
      throw new AppError('validation.invalid', 400, 'Invalid request body.')
    }
    const { channel, destination } = result.data

    const out = await requestOtp(deps.db, deps.env, {
      channel,
      destination,
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    })

    return reply.status(200).send({
      data: {
        expires_at: out.expiresAt.toISOString(),
        attempts_left: out.attemptsLeft,
      },
    })
  })
}
