import type { preHandlerHookHandler } from 'fastify'

export interface AuthUser {
  id: string
  plan: 'free' | 'plus' | 'pro'
  sessionId: string
}

export interface Entitlements {
  maxTripsLifetime: number | null
  maxReelsPerTrip: number | null
  smartRouting: boolean
  realtimeCollab: boolean
  premiumStays: boolean
}

export interface AuthModule {
  requireUser: preHandlerHookHandler
  getEntitlements: (userId: string) => Promise<Entitlements>
  assertCanCreateTrip: (userId: string) => Promise<void>
}

// Augment FastifyRequest with user
declare module 'fastify' {
  interface FastifyRequest {
    user: AuthUser | null
  }
}
