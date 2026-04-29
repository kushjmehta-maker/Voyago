import {
  pgEnum,
  pgTable,
  uuid,
  text,
  boolean,
  integer,
  smallint,
  timestamp,
  date,
  time,
  numeric,
} from 'drizzle-orm/pg-core'
import { users } from './auth.js'
import { travelPaceEnum, budgetTierEnum } from './personalization.js'

export const tripStateEnum = pgEnum('trip_state', [
  'draft',
  'processing',
  'ready',
  'editing',
  'optimizing',
  'locked',
  'archived',
  'failed',
])

export const tripItemKindEnum = pgEnum('trip_item_kind', [
  'place',
  'meal',
  'stay',
  'transit',
  'note',
  'custom',
])

export const collabRoleEnum = pgEnum('collab_role', ['viewer', 'editor', 'owner'])
export const inviteStatusEnum = pgEnum('invite_status', [
  'pending',
  'accepted',
  'declined',
  'expired',
])

export const trips = pgTable('trips', {
  id: uuid('id').primaryKey().defaultRandom(),
  ownerId: uuid('owner_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull().default('Untitled trip'),
  destination: text('destination'),
  // destination_geo GEOGRAPHY — omitted from Drizzle schema; added via raw migration
  startDate: date('start_date'),
  endDate: date('end_date'),
  pace: travelPaceEnum('pace').notNull().default('balanced'),
  vibes: text('vibes').array().notNull().default([]),
  budgetTier: budgetTierEnum('budget_tier').notNull().default('comfortable'),
  state: tripStateEnum('state').notNull().default('draft'),
  stateChangedAt: timestamp('state_changed_at', { withTimezone: true }).notNull().defaultNow(),
  coverImageUrl: text('cover_image_url'),
  shareSlug: text('share_slug').unique(),
  isPublic: boolean('is_public').notNull().default(false),
  totalItems: integer('total_items').notNull().default(0),
  totalReels: integer('total_reels').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
})

export const tripDays = pgTable('trip_days', {
  id: uuid('id').primaryKey().defaultRandom(),
  tripId: uuid('trip_id')
    .notNull()
    .references(() => trips.id, { onDelete: 'cascade' }),
  dayIndex: smallint('day_index').notNull(),
  theDate: date('the_date'),
  clusterId: text('cluster_id'),
  notes: text('notes'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const tripItems = pgTable('trip_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  tripId: uuid('trip_id')
    .notNull()
    .references(() => trips.id, { onDelete: 'cascade' }),
  dayId: uuid('day_id').references(() => tripDays.id, { onDelete: 'set null' }),
  kind: tripItemKindEnum('kind').notNull(),
  position: integer('position').notNull(),
  placeId: uuid('place_id'),
  stayId: uuid('stay_id'),
  sourceMediaId: uuid('source_media_id'),
  title: text('title').notNull(),
  startAt: time('start_at'),
  endAt: time('end_at'),
  durationMinutes: smallint('duration_minutes'),
  travelMinutesToNext: smallint('travel_minutes_to_next'),
  travelMode: text('travel_mode'),
  pinned: boolean('pinned').notNull().default(false),
  aiScore: numeric('ai_score', { precision: 5, scale: 4 }),
  notes: text('notes'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const tripCollaborators = pgTable('trip_collaborators', {
  id: uuid('id').primaryKey().defaultRandom(),
  tripId: uuid('trip_id')
    .notNull()
    .references(() => trips.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
  invitedEmail: text('invited_email'),
  role: collabRoleEnum('role').notNull().default('editor'),
  invitedBy: uuid('invited_by').references(() => users.id, { onDelete: 'set null' }),
  inviteToken: text('invite_token').unique(),
  // Phase 11 columns
  inviteEmail: text('invite_email'),
  status: inviteStatusEnum('status').notNull().default('pending'),
  invitedAt: timestamp('invited_at', { withTimezone: true }).notNull().defaultNow(),
  acceptedAt: timestamp('accepted_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const tripShares = pgTable('trip_shares', {
  id: uuid('id').primaryKey().defaultRandom(),
  tripId: uuid('trip_id')
    .notNull()
    .references(() => trips.id, { onDelete: 'cascade' }),
  slug: text('slug').notNull().unique(),
  views: integer('views').notNull().default(0),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  createdBy: uuid('created_by')
    .notNull()
    .references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export type Trip = typeof trips.$inferSelect
export type NewTrip = typeof trips.$inferInsert
export type TripDay = typeof tripDays.$inferSelect
export type NewTripDay = typeof tripDays.$inferInsert
export type TripItem = typeof tripItems.$inferSelect
export type NewTripItem = typeof tripItems.$inferInsert
export type TripCollaborator = typeof tripCollaborators.$inferSelect
