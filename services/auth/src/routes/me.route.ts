import { z } from 'zod'
import { AppError } from '@voyago/shared-types'
import type { Db } from '@voyago/db'
import {
  getUser,
  getProfile,
  getEntitlements,
  updateProfile,
  updateMarketingOptIn,
} from '../user.js'
import type { FastifyInstance } from 'fastify'

const PatchBodySchema = z.object({
  displayName: z.string().min(1).max(100).optional(),
  avatarUrl: z.string().url().optional(),
  preferredCurrency: z.string().length(3).optional(),
  timezone: z.string().min(1).optional(),
  marketingOptIn: z.boolean().optional(),
})

export function registerMeRoutes(
  app: FastifyInstance,
  deps: { db: Db; requireUser: import('fastify').preHandlerHookHandler },
): void {
  app.get('/v1/me', { preHandler: deps.requireUser }, async (req, reply) => {
    const user = req.user!
    const [dbUser, profile] = await Promise.all([
      getUser(deps.db, user.id),
      getProfile(deps.db, user.id),
    ])

    if (!dbUser) {
      throw new AppError('auth.user.not_found', 404, 'User not found.')
    }

    return reply.status(200).send({
      data: {
        id: dbUser.id,
        phone: dbUser.phone ?? null,
        email: dbUser.email ?? null,
        plan: dbUser.plan,
        planRenewsAt: dbUser.planRenewsAt?.toISOString() ?? null,
        tripsLifetimeCount: dbUser.tripsLifetimeCount,
        entitlements: getEntitlements(dbUser.plan),
        profile: profile
          ? {
              displayName: profile.displayName ?? null,
              avatarUrl: profile.avatarUrl ?? null,
              preferredCurrency: profile.preferredCurrency,
              timezone: profile.timezone,
            }
          : null,
      },
    })
  })

  app.patch('/v1/me', { preHandler: deps.requireUser }, async (req, reply) => {
    const user = req.user!
    const result = PatchBodySchema.safeParse(req.body)
    if (!result.success) {
      throw new AppError('validation.invalid', 400, 'Invalid request body.')
    }
    const { marketingOptIn, displayName, avatarUrl, preferredCurrency, timezone } = result.data

    const profilePatch: {
      displayName?: string
      avatarUrl?: string
      preferredCurrency?: string
      timezone?: string
    } = {}
    if (displayName !== undefined) profilePatch.displayName = displayName
    if (avatarUrl !== undefined) profilePatch.avatarUrl = avatarUrl
    if (preferredCurrency !== undefined) profilePatch.preferredCurrency = preferredCurrency
    if (timezone !== undefined) profilePatch.timezone = timezone

    if (Object.keys(profilePatch).length > 0) {
      await updateProfile(deps.db, user.id, profilePatch)
    }
    if (marketingOptIn !== undefined) {
      await updateMarketingOptIn(deps.db, user.id, marketingOptIn)
    }
    return reply.status(200).send({ data: { ok: true } })
  })
}
