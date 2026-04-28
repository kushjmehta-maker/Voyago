import {
  pgEnum,
  pgTable,
  uuid,
  text,
  integer,
  numeric,
  jsonb,
  timestamp,
} from 'drizzle-orm/pg-core'
import { mediaAssets } from './media.js'

export const extractionStatusEnum = pgEnum('extraction_status', [
  'pending',
  'running',
  'succeeded',
  'partial',
  'failed',
])

export const aiExtractions = pgTable('ai_extractions', {
  id: uuid('id').primaryKey().defaultRandom(),
  mediaId: uuid('media_id')
    .notNull()
    .references(() => mediaAssets.id, { onDelete: 'cascade' }),
  status: extractionStatusEnum('status').notNull().default('pending'),
  modelVersion: text('model_version').notNull(),
  attempt: integer('attempt').notNull().default(1),
  inputHash: text('input_hash'),
  candidates: jsonb('candidates').notNull().default([]),
  textEvidence: jsonb('text_evidence'),
  vibeSignals: jsonb('vibe_signals'),
  costUsd: numeric('cost_usd', { precision: 10, scale: 4 }),
  durationMs: integer('duration_ms'),
  failedReason: text('failed_reason'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export type AiExtraction = typeof aiExtractions.$inferSelect
export type NewAiExtraction = typeof aiExtractions.$inferInsert
