import {
  pgTable,
  uuid,
  text,
  doublePrecision,
  char,
  smallint,
  integer,
  numeric,
  boolean,
  jsonb,
  timestamp,
} from 'drizzle-orm/pg-core'

// ---------------------------------------------------------------------------
// place_categories
// ---------------------------------------------------------------------------

export const placeCategories = pgTable('place_categories', {
  slug: text('slug').primaryKey(),
  displayName: text('display_name').notNull(),
  parentSlug: text('parent_slug'),
  vibeAlignment: jsonb('vibe_alignment').notNull().default({}),
  defaultDurationMinutes: smallint('default_duration_minutes'),
})

export type PlaceCategory = typeof placeCategories.$inferSelect

// ---------------------------------------------------------------------------
// places
// ---------------------------------------------------------------------------

export const places = pgTable('places', {
  id: uuid('id').primaryKey().defaultRandom(),
  googlePlaceId: text('google_place_id').unique(),
  osmId: text('osm_id'),
  name: text('name').notNull(),
  shortDescription: text('short_description'),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  // geo GEOGRAPHY(POINT,4326) is a generated column in the DB — not mapped here.
  address: text('address'),
  city: text('city'),
  region: text('region'),
  country: char('country', { length: 2 }),
  primaryCategory: text('primary_category').notNull(),
  categories: text('categories').array().notNull().default([]),
  vibeTags: text('vibe_tags').array().notNull().default([]),
  popularity: numeric('popularity', { precision: 5, scale: 4 }).notNull().default('0'),
  ratingAvg: numeric('rating_avg', { precision: 2, scale: 1 }),
  ratingCount: integer('rating_count'),
  priceTier: smallint('price_tier'),
  openingHours: jsonb('opening_hours'),
  durationMinutesTypical: smallint('duration_minutes_typical'),
  enrichedAt: timestamp('enriched_at', { withTimezone: true }),
  enrichmentSource: text('enrichment_source'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
})

export type Place = typeof places.$inferSelect
export type NewPlace = typeof places.$inferInsert

// ---------------------------------------------------------------------------
// place_aliases
// ---------------------------------------------------------------------------

export const placeAliases = pgTable('place_aliases', {
  id: uuid('id').primaryKey().defaultRandom(),
  placeId: uuid('place_id')
    .notNull()
    .references(() => places.id, { onDelete: 'cascade' }),
  alias: text('alias').notNull(),
  source: text('source').notNull(),
  observedCount: integer('observed_count').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export type PlaceAlias = typeof placeAliases.$inferSelect

// ---------------------------------------------------------------------------
// place_images
// ---------------------------------------------------------------------------

export const placeImages = pgTable('place_images', {
  id: uuid('id').primaryKey().defaultRandom(),
  placeId: uuid('place_id')
    .notNull()
    .references(() => places.id, { onDelete: 'cascade' }),
  url: text('url').notNull(),
  source: text('source').notNull(),
  attribution: text('attribution'),
  width: smallint('width'),
  height: smallint('height'),
  isPrimary: boolean('is_primary').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export type PlaceImage = typeof placeImages.$inferSelect
