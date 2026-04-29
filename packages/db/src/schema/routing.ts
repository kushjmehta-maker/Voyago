import { pgTable, uuid, doublePrecision, integer, text, timestamp } from 'drizzle-orm/pg-core'

export const routingCache = pgTable('routing_cache', {
  id: uuid('id').primaryKey().defaultRandom(),
  originLat: doublePrecision('origin_lat').notNull(),
  originLng: doublePrecision('origin_lng').notNull(),
  destLat: doublePrecision('dest_lat').notNull(),
  destLng: doublePrecision('dest_lng').notNull(),
  mode: text('mode').notNull(),
  durationS: integer('duration_s').notNull(),
  distanceM: integer('distance_m').notNull(),
  provider: text('provider').notNull().default('mapbox'),
  computedAt: timestamp('computed_at', { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
})

export type RoutingCacheEntry = typeof routingCache.$inferSelect
