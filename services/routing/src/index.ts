import type { FastifyInstance } from 'fastify'
import type { Db } from '@voyago/db'
import type { AuthModule } from '@voyago/auth-service'
import { registerOptimizeRoute } from './routes/optimize.route.js'
import type { TravelMode } from './types.js'

export interface RoutingModuleDeps {
  db: Db
  auth: AuthModule
  mapboxToken?: string
  defaultMode?: TravelMode
}

export function registerRoutingModule(app: FastifyInstance, deps: RoutingModuleDeps): void {
  registerOptimizeRoute(app, {
    db: deps.db,
    auth: deps.auth,
    ...(deps.mapboxToken !== undefined ? { mapboxToken: deps.mapboxToken } : {}),
    defaultMode: deps.defaultMode ?? 'scooter',
  })
}

export { optimizeDay } from './optimize.js'
export type { TravelMode, RoutePoint, DistanceLeg, OptimizedDay } from './types.js'
