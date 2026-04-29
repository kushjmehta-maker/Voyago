import type { Db } from '@voyago/db'
import { itemComments } from '@voyago/db'
import { eq, and } from 'drizzle-orm'
import { AppError } from '@voyago/shared-types'

async function verifyTripAccess(db: Db, tripId: string, userId: string): Promise<void> {
  const tripRows = await db.execute<{ owner_id: string }>(
    `SELECT owner_id FROM trips WHERE id = '${tripId}' LIMIT 1`,
  )
  const tripRow = tripRows[0]
  if (!tripRow) throw new AppError('trip.not_found', 404, 'Trip not found.')
  if (tripRow.owner_id === userId) return

  const collabRows = await db.execute<{ status: string }>(
    `SELECT status FROM trip_collaborators WHERE trip_id = '${tripId}' AND user_id = '${userId}' LIMIT 1`,
  )
  const collabRow = collabRows[0]
  if (!collabRow || collabRow.status !== 'accepted') {
    throw new AppError('trip.not_found', 404, 'Trip not found.')
  }
}

export async function addComment(
  db: Db,
  tripId: string,
  tripItemId: string,
  userId: string,
  body: string,
): Promise<typeof itemComments.$inferSelect> {
  await verifyTripAccess(db, tripId, userId)
  const rows = await db
    .insert(itemComments)
    .values({ tripId, tripItemId, userId, body })
    .returning()
  const comment = rows[0]
  if (!comment) throw new AppError('comment.create_failed', 500, 'Failed to create comment.')
  return comment
}

export async function listComments(
  db: Db,
  tripId: string,
  tripItemId: string,
  userId: string,
): Promise<(typeof itemComments.$inferSelect)[]> {
  await verifyTripAccess(db, tripId, userId)
  return db
    .select()
    .from(itemComments)
    .where(and(eq(itemComments.tripId, tripId), eq(itemComments.tripItemId, tripItemId)))
}

export async function resolveComment(db: Db, commentId: string, userId: string): Promise<void> {
  const rows = await db.select().from(itemComments).where(eq(itemComments.id, commentId))
  const comment = rows[0]
  if (!comment) throw new AppError('comment.not_found', 404, 'Comment not found.')
  if (comment.userId !== userId) throw new AppError('comment.forbidden', 403, 'Not your comment.')

  await db
    .update(itemComments)
    .set({ resolvedAt: new Date(), resolvedBy: userId, updatedAt: new Date() })
    .where(eq(itemComments.id, commentId))
}
