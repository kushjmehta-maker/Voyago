import { eq, and, max } from 'drizzle-orm'
import type { Db } from '@voyago/db'
import { tripItems, tripDays } from '@voyago/db'
import { AppError } from '@voyago/shared-types'
import type { TripItemDTO, TripItemInput, TripItemPatchInput } from './types.js'
import { buildItemDTO } from './trip-mapper.js'
import { incrementTripTotalItems } from './trip.repo.js'

export async function addItem(db: Db, tripId: string, input: TripItemInput): Promise<TripItemDTO> {
  // Verify dayId belongs to the trip
  const [day] = await db
    .select({ id: tripDays.id })
    .from(tripDays)
    .where(and(eq(tripDays.id, input.dayId), eq(tripDays.tripId, tripId)))
    .limit(1)
  if (!day) {
    throw new AppError('trip.day_not_found', 404, 'Day not found.')
  }

  // Find next position
  const [posRow] = await db
    .select({ maxPos: max(tripItems.position) })
    .from(tripItems)
    .where(and(eq(tripItems.tripId, tripId), eq(tripItems.dayId, input.dayId)))

  const position = (posRow?.maxPos ?? -1) + 10 // gap of 10 for reordering

  const values: typeof tripItems.$inferInsert = {
    tripId,
    dayId: input.dayId,
    kind: input.kind,
    position,
    title: input.title,
    pinned: input.pinned ?? false,
  }
  if (input.startAt !== undefined) values.startAt = input.startAt
  if (input.endAt !== undefined) values.endAt = input.endAt
  if (input.notes !== undefined) values.notes = input.notes

  const [item] = await db.insert(tripItems).values(values).returning()

  await incrementTripTotalItems(db, tripId, 1)

  return buildItemDTO(item!)
}

export async function patchItem(
  db: Db,
  tripId: string,
  itemId: string,
  patch: TripItemPatchInput,
): Promise<TripItemDTO> {
  const [existing] = await db
    .select()
    .from(tripItems)
    .where(and(eq(tripItems.id, itemId), eq(tripItems.tripId, tripId)))
    .limit(1)

  if (!existing) throw new AppError('trip.item_not_found', 404, 'Item not found.')

  const updateValues: Record<string, unknown> = {}
  if ('dayId' in patch) updateValues['dayId'] = patch.dayId ?? null
  if ('position' in patch && patch.position !== undefined) updateValues['position'] = patch.position
  if ('title' in patch && patch.title !== undefined) updateValues['title'] = patch.title
  if ('startAt' in patch) updateValues['startAt'] = patch.startAt ?? null
  if ('endAt' in patch) updateValues['endAt'] = patch.endAt ?? null
  if ('notes' in patch) updateValues['notes'] = patch.notes ?? null
  if ('pinned' in patch && patch.pinned !== undefined) updateValues['pinned'] = patch.pinned

  if (Object.keys(updateValues).length === 0) return buildItemDTO(existing)

  const [updated] = await db
    .update(tripItems)
    .set(updateValues)
    .where(eq(tripItems.id, itemId))
    .returning()

  return buildItemDTO(updated!)
}

export async function deleteItem(db: Db, tripId: string, itemId: string): Promise<void> {
  const [existing] = await db
    .select({ id: tripItems.id })
    .from(tripItems)
    .where(and(eq(tripItems.id, itemId), eq(tripItems.tripId, tripId)))
    .limit(1)

  if (!existing) throw new AppError('trip.item_not_found', 404, 'Item not found.')

  await db.delete(tripItems).where(eq(tripItems.id, itemId))
  await incrementTripTotalItems(db, tripId, -1)
}
