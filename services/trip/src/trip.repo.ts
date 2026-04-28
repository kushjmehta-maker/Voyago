import { eq, and, isNull, lt, or, desc } from 'drizzle-orm'
import type { Db } from '@voyago/db'
import { trips, tripDays, tripItems, users } from '@voyago/db'
import { AppError } from '@voyago/shared-types'
import { assertTransition } from './state-machine.js'
import type {
  TripDTO,
  TripSummaryDTO,
  TripCreateInput,
  TripPatchInput,
  TripState,
} from './types.js'
import { buildTripDTO } from './trip-mapper.js'

// ---------------------------------------------------------------------------
// Cursor helpers
// ---------------------------------------------------------------------------

function encodeCursor(updatedAt: Date, id: string): string {
  return Buffer.from(JSON.stringify({ updatedAt: updatedAt.toISOString(), id })).toString('base64')
}

function decodeCursor(raw: string): { updatedAt: Date; id: string } | null {
  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64').toString('utf-8')) as {
      updatedAt: string
      id: string
    }
    return { updatedAt: new Date(parsed.updatedAt), id: parsed.id }
  } catch {
    return null
  }
}

// ---------------------------------------------------------------------------
// Finders
// ---------------------------------------------------------------------------

export async function findTripForUser(db: Db, userId: string, tripId: string) {
  const [row] = await db
    .select()
    .from(trips)
    .where(and(eq(trips.id, tripId), eq(trips.ownerId, userId), isNull(trips.deletedAt)))
    .limit(1)
  return row ?? null
}

export function requireTripForUser(
  trip: Awaited<ReturnType<typeof findTripForUser>>,
  _tripId: string,
) {
  if (!trip) throw new AppError('trip.not_found', 404, 'Trip not found.')
  return trip
}

// ---------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------

export async function createTrip(db: Db, userId: string, input: TripCreateInput): Promise<TripDTO> {
  const [trip] = await db
    .insert(trips)
    .values({
      ownerId: userId,
      title: input.title ?? 'Untitled trip',
      destination: input.destination ?? null,
      startDate: input.startDate ?? null,
      endDate: input.endDate ?? null,
      pace: input.pace ?? 'balanced',
      vibes: input.vibes ?? [],
      budgetTier: input.budgetTier ?? 'comfortable',
    })
    .returning()

  await incrementTripsLifetimeCount(db, userId)
  return buildTripDTO(trip!, [])
}

// ---------------------------------------------------------------------------
// List
// ---------------------------------------------------------------------------

export async function listTrips(
  db: Db,
  userId: string,
  opts: { cursor?: string | undefined; limit?: number | undefined; state?: TripState | undefined },
): Promise<{ items: TripSummaryDTO[]; nextCursor: string | null }> {
  const limit = opts.limit ?? 20
  const cursor = opts.cursor ? decodeCursor(opts.cursor) : null

  const baseConditions = and(
    eq(trips.ownerId, userId),
    isNull(trips.deletedAt),
    opts.state ? eq(trips.state, opts.state) : undefined,
    cursor
      ? or(
          lt(trips.updatedAt, cursor.updatedAt),
          and(eq(trips.updatedAt, cursor.updatedAt), lt(trips.id, cursor.id)),
        )
      : undefined,
  )

  const rows = await db
    .select()
    .from(trips)
    .where(baseConditions)
    .orderBy(desc(trips.updatedAt), desc(trips.id))
    .limit(limit + 1)

  const hasMore = rows.length > limit
  const slice = hasMore ? rows.slice(0, limit) : rows

  const items: TripSummaryDTO[] = slice.map((r) => ({
    id: r.id,
    title: r.title,
    state: r.state as TripState,
    destination: r.destination,
    startDate: r.startDate,
    endDate: r.endDate,
    totalItems: r.totalItems,
    totalReels: r.totalReels,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  }))

  const lastItem = items[items.length - 1]
  const nextCursor =
    hasMore && lastItem ? encodeCursor(new Date(lastItem.updatedAt), lastItem.id) : null

  return { items, nextCursor }
}

// ---------------------------------------------------------------------------
// Get (with days + items)
// ---------------------------------------------------------------------------

export async function getTripWithDays(db: Db, userId: string, tripId: string): Promise<TripDTO> {
  const trip = requireTripForUser(await findTripForUser(db, userId, tripId), tripId)

  const [days, items] = await Promise.all([
    db.select().from(tripDays).where(eq(tripDays.tripId, tripId)).orderBy(tripDays.dayIndex),
    db.select().from(tripItems).where(eq(tripItems.tripId, tripId)).orderBy(tripItems.position),
  ])

  return buildTripDTO(trip, days, items)
}

// ---------------------------------------------------------------------------
// Patch
// ---------------------------------------------------------------------------

export async function patchTrip(
  db: Db,
  userId: string,
  tripId: string,
  patch: TripPatchInput,
): Promise<TripDTO> {
  requireTripForUser(await findTripForUser(db, userId, tripId), tripId)

  const updateValues: Record<string, unknown> = {}
  if ('title' in patch && patch.title !== undefined) updateValues['title'] = patch.title
  if ('destination' in patch) updateValues['destination'] = patch.destination ?? null
  if ('startDate' in patch) updateValues['startDate'] = patch.startDate ?? null
  if ('endDate' in patch) updateValues['endDate'] = patch.endDate ?? null
  if ('pace' in patch && patch.pace !== undefined) updateValues['pace'] = patch.pace
  if ('vibes' in patch && patch.vibes !== undefined) updateValues['vibes'] = patch.vibes
  if ('budgetTier' in patch && patch.budgetTier !== undefined)
    updateValues['budgetTier'] = patch.budgetTier

  if (Object.keys(updateValues).length > 0) {
    await db.update(trips).set(updateValues).where(eq(trips.id, tripId))
  }

  // Rematerialize trip_days.the_date when start_date changes
  if ('startDate' in patch) {
    const newStartDate = patch.startDate ?? null
    const dayRows = await db
      .select({ id: tripDays.id, dayIndex: tripDays.dayIndex })
      .from(tripDays)
      .where(eq(tripDays.tripId, tripId))

    for (const day of dayRows) {
      const theDate =
        newStartDate !== null
          ? new Date(new Date(newStartDate).getTime() + day.dayIndex * 86_400_000)
              .toISOString()
              .slice(0, 10)
          : null
      await db.update(tripDays).set({ theDate }).where(eq(tripDays.id, day.id))
    }
  }

  return getTripWithDays(db, userId, tripId)
}

// ---------------------------------------------------------------------------
// State transitions
// ---------------------------------------------------------------------------

export async function advanceTripState(
  db: Db,
  userId: string,
  tripId: string,
  to: TripState,
): Promise<TripDTO> {
  const existing = requireTripForUser(await findTripForUser(db, userId, tripId), tripId)
  assertTransition(existing.state as TripState, to)

  const now = new Date()
  await db.update(trips).set({ state: to, stateChangedAt: now }).where(eq(trips.id, tripId))
  return getTripWithDays(db, userId, tripId)
}

// ---------------------------------------------------------------------------
// Soft delete
// ---------------------------------------------------------------------------

export async function softDeleteTrip(db: Db, userId: string, tripId: string): Promise<void> {
  requireTripForUser(await findTripForUser(db, userId, tripId), tripId)
  await db.update(trips).set({ deletedAt: new Date() }).where(eq(trips.id, tripId))
}

// ---------------------------------------------------------------------------
// Counter helpers
// ---------------------------------------------------------------------------

async function incrementTripsLifetimeCount(db: Db, userId: string): Promise<void> {
  const [row] = await db
    .select({ count: users.tripsLifetimeCount })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)
  if (row) {
    await db
      .update(users)
      .set({ tripsLifetimeCount: row.count + 1 })
      .where(eq(users.id, userId))
  }
}

export async function incrementTripTotalItems(
  db: Db,
  tripId: string,
  delta: 1 | -1,
): Promise<void> {
  const [row] = await db
    .select({ count: trips.totalItems })
    .from(trips)
    .where(eq(trips.id, tripId))
    .limit(1)
  if (row) {
    await db
      .update(trips)
      .set({ totalItems: Math.max(0, row.count + delta) })
      .where(eq(trips.id, tripId))
  }
}
