import type { FastifyInstance, preHandlerHookHandler } from 'fastify'
import { AppError } from '@voyago/shared-types'
import type { Db } from '@voyago/db'
import type { AuthEnv } from './env.js'
import type { AuthModule } from './types.js'
import './types.js' // side-effect: augments FastifyRequest with .user
import { verifyAccess } from './jwt.js'
import { getUser, getEntitlements as buildEntitlements } from './user.js'
import { assertCanCreateTrip as _assertCanCreateTrip } from './plan-gates.js'
import { registerOtpRequestRoute } from './routes/otp-request.route.js'
import { registerOtpVerifyRoute } from './routes/otp-verify.route.js'
import { registerRefreshRoute } from './routes/refresh.route.js'
import { registerLogoutRoute } from './routes/logout.route.js'
import { registerMeRoutes } from './routes/me.route.js'
import { registerMeSessionsRoutes } from './routes/me-sessions.route.js'

function makeRequireUser(deps: { db: Db; env: AuthEnv }): preHandlerHookHandler {
  return async function requireUser(req) {
    const authHeader = req.headers.authorization
    if (!authHeader?.startsWith('Bearer ')) {
      throw new AppError('auth.missing', 401, 'Authentication required.')
    }
    const token = authHeader.slice(7)
    try {
      const payload = await verifyAccess(token, deps.env)
      req.user = {
        id: payload.sub,
        plan: payload.plan as 'free' | 'plus' | 'pro',
        sessionId: payload.sid,
      }
    } catch {
      throw new AppError('auth.invalid', 401, 'Invalid or expired token.')
    }
  }
}

export function registerAuthModule(
  app: FastifyInstance,
  deps: { db: Db; env: AuthEnv },
): AuthModule {
  app.decorateRequest('user', null)

  const requireUser = makeRequireUser(deps)

  registerOtpRequestRoute(app, deps)
  registerOtpVerifyRoute(app, deps)
  registerRefreshRoute(app, deps)
  registerLogoutRoute(app, { db: deps.db })
  registerMeRoutes(app, { db: deps.db, requireUser })
  registerMeSessionsRoutes(app, { db: deps.db, requireUser })

  return {
    requireUser,
    getEntitlements: async (userId: string) => {
      const user = await getUser(deps.db, userId)
      return buildEntitlements(user?.plan ?? 'free')
    },
    assertCanCreateTrip: (userId: string) => _assertCanCreateTrip(deps.db, userId),
  }
}

export type { AuthModule, AuthEnv }
export { parseAuthEnv } from './env.js'
