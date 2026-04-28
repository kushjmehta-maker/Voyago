import { pgTable, text, uuid, smallint, jsonb, timestamp } from 'drizzle-orm/pg-core'
import { users } from './auth.js'

export const idempotencyKeys = pgTable('idempotency_keys', {
  key: text('key').primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  route: text('route').notNull(),
  requestHash: text('request_hash').notNull(),
  responseStatus: smallint('response_status'),
  responseBody: jsonb('response_body'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
})

export type IdempotencyKey = typeof idempotencyKeys.$inferSelect
