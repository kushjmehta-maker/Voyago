import { pgEnum, pgTable, uuid, text, integer, numeric, timestamp } from 'drizzle-orm/pg-core'
import { users } from './auth.js'
import { places } from './places.js'

export const travelPaceEnum = pgEnum('travel_pace', ['relaxed', 'balanced', 'packed'])
export const budgetTierEnum = pgEnum('budget_tier', [
  'backpacker',
  'comfortable',
  'premium',
  'luxury',
])
export const signalTypeEnum = pgEnum('signal_type', [
  'view',
  'save',
  'remove',
  'click',
  'book_started',
  'book_completed',
])

export const personalizationProfiles = pgTable('personalization_profiles', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  vibes: text('vibes').array().notNull().default([]),
  defaultPace: travelPaceEnum('default_pace').notNull().default('balanced'),
  defaultBudget: budgetTierEnum('default_budget').notNull().default('comfortable'),
  globalSignalCount: integer('global_signal_count').notNull().default(0),
  weightsOverride: text('weights_override'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const userPreferenceSignals = pgTable('user_preference_signals', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  placeId: uuid('place_id').references(() => places.id, { onDelete: 'set null' }),
  category: text('category'),
  vibes: text('vibes').array().notNull().default([]),
  signalType: signalTypeEnum('signal_type').notNull(),
  weight: numeric('weight', { precision: 5, scale: 3 }).notNull().default('1.0'),
  tripId: uuid('trip_id'), // FK enforced in migration; omitted here to avoid circular import
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export type PersonalizationProfile = typeof personalizationProfiles.$inferSelect
export type UserPreferenceSignal = typeof userPreferenceSignals.$inferSelect
