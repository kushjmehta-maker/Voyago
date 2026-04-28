import {
  pgEnum,
  pgTable,
  uuid,
  text,
  boolean,
  integer,
  smallint,
  timestamp,
} from 'drizzle-orm/pg-core'

export const userStatusEnum = pgEnum('user_status', ['active', 'suspended', 'deleted'])
export const planTierEnum = pgEnum('plan_tier', ['free', 'plus', 'pro'])
export const otpChannelEnum = pgEnum('otp_channel', ['email', 'phone'])

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  // declared as text; DB column is CITEXT — case-insensitive matching is DB-enforced
  email: text('email').unique(),
  phone: text('phone').unique(),
  status: userStatusEnum('status').notNull().default('active'),
  plan: planTierEnum('plan').notNull().default('free'),
  planRenewsAt: timestamp('plan_renews_at', { withTimezone: true }),
  tripsLifetimeCount: integer('trips_lifetime_count').notNull().default(0),
  isAdmin: boolean('is_admin').notNull().default(false),
  marketingOptIn: boolean('marketing_opt_in').notNull().default(false),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
})

export const userProfiles = pgTable('user_profiles', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  displayName: text('display_name'),
  avatarUrl: text('avatar_url'),
  homeCity: text('home_city'),
  preferredCurrency: text('preferred_currency').notNull().default('INR'),
  preferredLanguage: text('preferred_language').notNull().default('en'),
  deviceLocale: text('device_locale'),
  timezone: text('timezone').notNull().default('Asia/Kolkata'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const otpAttempts = pgTable('otp_attempts', {
  id: uuid('id').primaryKey().defaultRandom(),
  channel: otpChannelEnum('channel').notNull(),
  destination: text('destination').notNull(),
  codeHash: text('code_hash').notNull(),
  attemptsLeft: smallint('attempts_left').notNull().default(3),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  consumedAt: timestamp('consumed_at', { withTimezone: true }),
  ip: text('ip'),
  userAgent: text('user_agent'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const userSessions = pgTable('user_sessions', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  refreshTokenHash: text('refresh_token_hash').notNull(),
  deviceId: text('device_id'),
  userAgent: text('user_agent'),
  ip: text('ip'),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  rotatedTo: uuid('rotated_to'),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export type User = typeof users.$inferSelect
export type NewUser = typeof users.$inferInsert
export type UserProfile = typeof userProfiles.$inferSelect
export type OtpAttempt = typeof otpAttempts.$inferSelect
export type UserSession = typeof userSessions.$inferSelect
