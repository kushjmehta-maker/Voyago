import { eq } from 'drizzle-orm'
import type { Db } from '@voyago/db'
import { tripDays } from '@voyago/db'
import type { TripDayDTO } from './types.js'
import { buildDayDTO } from './trip-mapper.js'
import { AppError } from '@voyago/shared-types'

export async function addDay(db: Db, tripId: string): Promise<TripDayDTO> {
  const existing = await db
    .select({ dayIndex: tripDays.dayIndex })
    .from(tripDays)
    .where(eq(tripDays.tripId, tripId))
    .orderBy(tripDays.dayIndex)

  const nextIndex = existing.length > 0 ? existing[existing.length - 1]!.dayIndex + 1 : 0

  const [day] = await db.insert(tripDays).values({ tripId, dayIndex: nextIndex }).returning()
  return buildDayDTO(day!, [])
}

export async function deleteDay(db: Db, tripId: string, dayId: string): Promise<void> {
  const [day] = await db.select().from(tripDays).where(eq(tripDays.id, dayId)).limit(1)
  if (!day || day.tripId !== tripId) {
    throw new AppError('trip.day_not_found', 404, 'Day not found.')
  }
  await db.delete(tripDays).where(eq(tripDays.id, dayId))
}
