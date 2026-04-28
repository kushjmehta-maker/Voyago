import { pgEnum, pgTable, uuid, text, smallint, jsonb, timestamp } from 'drizzle-orm/pg-core'
import { trips } from './trips.js'
import { users } from './auth.js'

export const mediaSourceEnum = pgEnum('media_source', ['instagram', 'youtube', 'tiktok', 'manual'])
export const mediaStatusEnum = pgEnum('media_status', [
  'pending',
  'fetched',
  'extracting',
  'enriched',
  'failed',
])

export const mediaAssets = pgTable('media_assets', {
  id: uuid('id').primaryKey().defaultRandom(),
  tripId: uuid('trip_id')
    .notNull()
    .references(() => trips.id, { onDelete: 'cascade' }),
  addedBy: uuid('added_by')
    .notNull()
    .references(() => users.id),
  source: mediaSourceEnum('source').notNull(),
  sourceUrl: text('source_url').notNull(),
  sourceId: text('source_id'),
  title: text('title'),
  caption: text('caption'),
  thumbnailUrl: text('thumbnail_url'),
  durationSeconds: smallint('duration_seconds'),
  authorUsername: text('author_username'),
  rawMetadata: jsonb('raw_metadata'),
  status: mediaStatusEnum('status').notNull().default('pending'),
  failureReason: text('failure_reason'),
  retryCount: smallint('retry_count').notNull().default(0),
  hash: text('hash'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export type MediaAsset = typeof mediaAssets.$inferSelect
export type NewMediaAsset = typeof mediaAssets.$inferInsert
