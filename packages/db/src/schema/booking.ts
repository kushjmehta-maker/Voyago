import { pgTable, uuid, text, integer, jsonb, timestamp } from 'drizzle-orm/pg-core'

export const bookingWebhooks = pgTable('booking_webhooks', {
  id: uuid('id').primaryKey().defaultRandom(),
  partner: text('partner').notNull(),
  eventType: text('event_type').notNull(),
  payload: jsonb('payload').notNull(),
  processedAt: timestamp('processed_at', { withTimezone: true }),
  error: text('error'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const revenueLedger = pgTable('revenue_ledger', {
  id: uuid('id').primaryKey().defaultRandom(),
  period: text('period').notNull(),
  partner: text('partner').notNull(),
  grossInr: integer('gross_inr').notNull().default(0),
  commissionInr: integer('commission_inr').notNull().default(0),
  conversions: integer('conversions').notNull().default(0),
  clicks: integer('clicks').notNull().default(0),
  impressions: integer('impressions').notNull().default(0),
  varianceNote: text('variance_note'),
  closedAt: timestamp('closed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})
