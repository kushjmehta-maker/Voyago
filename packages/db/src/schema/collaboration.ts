import { pgTable, uuid, text, timestamp } from 'drizzle-orm/pg-core'

export const itemComments = pgTable('item_comments', {
  id: uuid('id').primaryKey().defaultRandom(),
  tripItemId: uuid('trip_item_id').notNull(),
  tripId: uuid('trip_id').notNull(),
  userId: uuid('user_id').notNull(),
  body: text('body').notNull(),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  resolvedBy: uuid('resolved_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})
