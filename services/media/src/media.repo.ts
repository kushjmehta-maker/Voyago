import { createHash } from 'crypto'
import { eq, and, isNull, count, sql } from 'drizzle-orm'
import type { Db } from '@voyago/db'
import { trips, mediaAssets, users } from '@voyago/db'
import { AppError } from '@voyago/shared-types'
import type { MediaDTO, MediaStatus, FetchedMeta } from './types.js'

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const FREE_MAX_REELS_PER_TRIP = 15

// ---------------------------------------------------------------------------
// Hash helper
// ---------------------------------------------------------------------------

export function hashUrl(url: string): string {
  return createHash('sha256').update(url).digest('hex')
}

// ---------------------------------------------------------------------------
// Mapper
// ---------------------------------------------------------------------------

function toDTO(row: typeof mediaAssets.$inferSelect): MediaDTO {
  return {
    id: row.id,
    tripId: row.tripId,
    addedBy: row.addedBy,
    source: row.source as MediaDTO['source'],
    sourceUrl: row.sourceUrl,
    sourceId: row.sourceId,
    title: row.title,
    caption: row.caption,
    thumbnailUrl: row.thumbnailUrl,
    durationSeconds: row.durationSeconds,
    authorUsername: row.authorUsername,
    status: row.status as MediaStatus,
    failureReason: row.failureReason,
    retryCount: row.retryCount,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

// ---------------------------------------------------------------------------
// Trip ownership guard (local — avoids cross-service import)
// ---------------------------------------------------------------------------

async function requireTripOwner(db: Db, tripId: string, userId: string): Promise<void> {
  const [row] = await db
    .select({ id: trips.id })
    .from(trips)
    .where(and(eq(trips.id, tripId), eq(trips.ownerId, userId), isNull(trips.deletedAt)))
    .limit(1)
  if (!row) throw new AppError('trip.not_found', 404, 'Trip not found.')
}

// ---------------------------------------------------------------------------
// Plan gate
// ---------------------------------------------------------------------------

async function assertCanAddReel(db: Db, userId: string, tripId: string): Promise<void> {
  const [userRow] = await db
    .select({ plan: users.plan })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)
  if (!userRow) throw new AppError('auth.user.not_found', 404, 'User not found.')

  if (userRow.plan === 'free') {
    const rows = await db
      .select({ total: count() })
      .from(mediaAssets)
      .where(eq(mediaAssets.tripId, tripId))
    const total = rows[0]?.total ?? 0
    if (total >= FREE_MAX_REELS_PER_TRIP) {
      throw new AppError(
        'plan.limit.reels',
        403,
        `Free plan allows ${FREE_MAX_REELS_PER_TRIP} reels per trip. Upgrade to add more.`,
      )
    }
  }
}

// ---------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------

export async function createMedia(
  db: Db,
  userId: string,
  tripId: string,
  source: 'instagram' | 'youtube',
  sourceId: string,
  sourceUrl: string,
): Promise<MediaDTO> {
  await requireTripOwner(db, tripId, userId)
  await assertCanAddReel(db, userId, tripId)

  const hash = hashUrl(sourceUrl)

  // Duplicate guard — UNIQUE constraint will also catch this, but return a clear error first
  const [dup] = await db
    .select({ id: mediaAssets.id })
    .from(mediaAssets)
    .where(and(eq(mediaAssets.tripId, tripId), eq(mediaAssets.hash, hash)))
    .limit(1)
  if (dup) throw new AppError('media.dup_in_trip', 409, 'This reel is already in the trip.')

  const [row] = await db
    .insert(mediaAssets)
    .values({ tripId, addedBy: userId, source, sourceId, sourceUrl, hash, status: 'pending' })
    .returning()

  await db
    .update(trips)
    .set({ totalReels: sql`${trips.totalReels} + 1` })
    .where(eq(trips.id, tripId))

  return toDTO(row!)
}

// ---------------------------------------------------------------------------
// List
// ---------------------------------------------------------------------------

export async function listMedia(db: Db, userId: string, tripId: string): Promise<MediaDTO[]> {
  await requireTripOwner(db, tripId, userId)
  const rows = await db
    .select()
    .from(mediaAssets)
    .where(eq(mediaAssets.tripId, tripId))
    .orderBy(mediaAssets.createdAt)
  return rows.map(toDTO)
}

// ---------------------------------------------------------------------------
// Find (for worker)
// ---------------------------------------------------------------------------

export async function findMediaById(
  db: Db,
  mediaId: string,
): Promise<typeof mediaAssets.$inferSelect | null> {
  const [row] = await db.select().from(mediaAssets).where(eq(mediaAssets.id, mediaId)).limit(1)
  return row ?? null
}

// ---------------------------------------------------------------------------
// Update status (used by ingest worker)
// ---------------------------------------------------------------------------

export async function updateMediaAfterFetch(
  db: Db,
  mediaId: string,
  meta: FetchedMeta,
): Promise<void> {
  await db
    .update(mediaAssets)
    .set({
      title: meta.title,
      caption: meta.caption,
      thumbnailUrl: meta.thumbnailUrl,
      durationSeconds: meta.durationSeconds,
      authorUsername: meta.authorUsername,
      rawMetadata: meta.rawMetadata,
      status: 'fetched',
      failureReason: null,
    })
    .where(eq(mediaAssets.id, mediaId))
}

export async function markMediaFailed(
  db: Db,
  mediaId: string,
  reason: string,
  retryCount: number,
): Promise<void> {
  await db
    .update(mediaAssets)
    .set({ status: 'failed', failureReason: reason, retryCount })
    .where(eq(mediaAssets.id, mediaId))
}

// ---------------------------------------------------------------------------
// Retry
// ---------------------------------------------------------------------------

export async function requeueMedia(
  db: Db,
  userId: string,
  tripId: string,
  mediaId: string,
): Promise<MediaDTO> {
  await requireTripOwner(db, tripId, userId)

  const [row] = await db
    .select()
    .from(mediaAssets)
    .where(and(eq(mediaAssets.id, mediaId), eq(mediaAssets.tripId, tripId)))
    .limit(1)

  if (!row) throw new AppError('media.not_found', 404, 'Media not found.')
  if (row.status !== 'failed') {
    throw new AppError('media.not_failed', 409, 'Only failed media can be retried.')
  }

  await db.update(mediaAssets).set({ status: 'pending' }).where(eq(mediaAssets.id, mediaId))

  return toDTO({ ...row, status: 'pending' })
}

// ---------------------------------------------------------------------------
// Delete
// ---------------------------------------------------------------------------

export async function deleteMedia(
  db: Db,
  userId: string,
  tripId: string,
  mediaId: string,
): Promise<void> {
  await requireTripOwner(db, tripId, userId)

  const [row] = await db
    .select({ id: mediaAssets.id })
    .from(mediaAssets)
    .where(and(eq(mediaAssets.id, mediaId), eq(mediaAssets.tripId, tripId)))
    .limit(1)

  if (!row) throw new AppError('media.not_found', 404, 'Media not found.')

  await db.delete(mediaAssets).where(eq(mediaAssets.id, mediaId))

  await db
    .update(trips)
    .set({ totalReels: sql`GREATEST(0, ${trips.totalReels} - 1)` })
    .where(eq(trips.id, tripId))
}
