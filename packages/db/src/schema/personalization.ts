import { pgEnum, pgTable, uuid, text, integer, timestamp } from 'drizzle-orm/pg-core'
import { users } from './auth.js'

export const travelPaceEnum = pgEnum('travel_pace', ['relaxed', 'balanced', 'packed'])
export const budgetTierEnum = pgEnum('budget_tier', [
  'backpacker',
  'comfortable',
  'premium',
  'luxury',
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

export type PersonalizationProfile = typeof personalizationProfiles.$inferSelect
