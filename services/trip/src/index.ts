import type { FastifyInstance } from 'fastify'
import type { Db } from '@voyago/db'
import type { AuthModule } from '@voyago/auth-service'
import { registerTripsRoutes } from './routes/trips.route.js'
import { registerTripRoutes } from './routes/trip.route.js'
import { registerTripActionRoutes } from './routes/trip-actions.route.js'
import { registerTripDayRoutes } from './routes/trip-days.route.js'
import { registerTripItemRoutes } from './routes/trip-items.route.js'

export function registerTripModule(app: FastifyInstance, deps: { db: Db; auth: AuthModule }): void {
  registerTripsRoutes(app, deps)
  registerTripRoutes(app, deps)
  registerTripActionRoutes(app, deps)
  registerTripDayRoutes(app, deps)
  registerTripItemRoutes(app, deps)
}

export type {
  TripState,
  TripItemKind,
  TripDTO,
  TripSummaryDTO,
  TripDayDTO,
  TripItemDTO,
} from './types.js'
