import { eq, and, isNull } from 'drizzle-orm'
import type { Db, User, UserProfile } from '@voyago/db'
import { users, userProfiles } from '@voyago/db'
import type { Entitlements } from './types.js'

const FREE_ENTITLEMENTS: Entitlements = {
  maxTripsLifetime: 3,
  maxReelsPerTrip: 1,
  smartRouting: false,
  realtimeCollab: false,
  premiumStays: false,
}

const PLUS_ENTITLEMENTS: Entitlements = {
  maxTripsLifetime: null,
  maxReelsPerTrip: 5,
  smartRouting: true,
  realtimeCollab: false,
  premiumStays: false,
}

const PRO_ENTITLEMENTS: Entitlements = {
  maxTripsLifetime: null,
  maxReelsPerTrip: null,
  smartRouting: true,
  realtimeCollab: true,
  premiumStays: true,
}

export async function findUserByDestination(
  db: Db,
  channel: 'phone' | 'email',
  destination: string,
): Promise<User | undefined> {
  const [row] = await db
    .select()
    .from(users)
    .where(
      and(
        channel === 'phone' ? eq(users.phone, destination) : eq(users.email, destination),
        isNull(users.deletedAt),
      ),
    )
    .limit(1)
  return row
}

export async function getUser(db: Db, userId: string): Promise<User | undefined> {
  const [row] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, userId), isNull(users.deletedAt)))
    .limit(1)
  return row
}

export async function upsertUser(
  db: Db,
  channel: 'phone' | 'email',
  destination: string,
): Promise<{ user: User; isNew: boolean }> {
  const existing = await findUserByDestination(db, channel, destination)
  if (existing) {
    await db.update(users).set({ lastSeenAt: new Date() }).where(eq(users.id, existing.id))
    return { user: existing, isNew: false }
  }

  const values = channel === 'phone' ? { phone: destination } : { email: destination }

  const [created] = await db.insert(users).values(values).returning()
  await db.insert(userProfiles).values({ userId: created!.id })
  return { user: created!, isNew: true }
}

export async function getProfile(db: Db, userId: string): Promise<UserProfile | undefined> {
  const [row] = await db.select().from(userProfiles).where(eq(userProfiles.userId, userId)).limit(1)
  return row
}

export async function updateProfile(
  db: Db,
  userId: string,
  patch: {
    displayName?: string
    avatarUrl?: string
    preferredCurrency?: string
    timezone?: string
  },
): Promise<void> {
  await db.update(userProfiles).set(patch).where(eq(userProfiles.userId, userId))
}

export async function updateMarketingOptIn(db: Db, userId: string, value: boolean): Promise<void> {
  await db.update(users).set({ marketingOptIn: value }).where(eq(users.id, userId))
}

export function getEntitlements(plan: string): Entitlements {
  if (plan === 'plus') return PLUS_ENTITLEMENTS
  if (plan === 'pro') return PRO_ENTITLEMENTS
  return FREE_ENTITLEMENTS
}
