import type { Db } from '@voyago/db'
import { tripCollaborators } from '@voyago/db'
import { eq, and } from 'drizzle-orm'
import { randomBytes } from 'crypto'
import { AppError } from '@voyago/shared-types'

async function verifyTripOwner(db: Db, tripId: string, userId: string): Promise<void> {
  const rows = await db.execute<{ owner_id: string }>(
    `SELECT owner_id FROM trips WHERE id = '${tripId}' LIMIT 1`,
  )
  const row = rows[0]
  if (!row) throw new AppError('trip.not_found', 404, 'Trip not found.')
  if (row.owner_id !== userId)
    throw new AppError('collab.forbidden', 403, 'Only the trip owner can invite collaborators.')
}

async function verifyTripAccess(db: Db, tripId: string, userId: string): Promise<void> {
  // Owner always has access
  const tripRows = await db.execute<{ owner_id: string }>(
    `SELECT owner_id FROM trips WHERE id = '${tripId}' LIMIT 1`,
  )
  const tripRow = tripRows[0]
  if (!tripRow) throw new AppError('trip.not_found', 404, 'Trip not found.')
  if (tripRow.owner_id === userId) return

  // Check collaborator membership
  const collabRows = await db.execute<{ status: string }>(
    `SELECT status FROM trip_collaborators WHERE trip_id = '${tripId}' AND user_id = '${userId}' LIMIT 1`,
  )
  const collabRow = collabRows[0]
  if (!collabRow || collabRow.status !== 'accepted') {
    throw new AppError('trip.not_found', 404, 'Trip not found.')
  }
}

export async function inviteCollaborator(
  db: Db,
  tripId: string,
  inviterId: string,
  inviteEmail: string,
  role: 'editor' | 'viewer' = 'editor',
): Promise<{ inviteToken: string }> {
  await verifyTripOwner(db, tripId, inviterId)

  const inviteToken = randomBytes(24).toString('hex')

  // Check if this email already has a user account
  const userRows = await db.execute<{ id: string }>(
    `SELECT id FROM users WHERE email = '${inviteEmail}' LIMIT 1`,
  )
  const userRow = userRows[0]
  const userId = userRow?.id

  if (userId) {
    // Upsert collaborator row
    await db
      .insert(tripCollaborators)
      .values({
        tripId,
        userId,
        role,
        invitedBy: inviterId,
        inviteToken,
        inviteEmail,
        status: 'pending',
      })
      .onConflictDoUpdate({
        target: [tripCollaborators.tripId, tripCollaborators.userId],
        set: {
          role,
          inviteToken,
          inviteEmail,
          status: 'pending',
          updatedAt: new Date(),
        },
      })
  } else {
    // No account yet — store invite by email; user claimed on signup
    await db.insert(tripCollaborators).values({
      tripId,
      userId: '00000000-0000-0000-0000-000000000000', // placeholder
      role,
      invitedBy: inviterId,
      inviteToken,
      inviteEmail,
      status: 'pending',
    })
  }

  return { inviteToken }
}

export async function acceptInvite(
  db: Db,
  inviteToken: string,
  acceptingUserId: string,
): Promise<{ tripId: string }> {
  const rows = await db
    .select()
    .from(tripCollaborators)
    .where(eq(tripCollaborators.inviteToken, inviteToken))

  const collab = rows[0]
  if (!collab) throw new AppError('collab.invite_not_found', 404, 'Invite not found or expired.')
  if (collab.status !== 'pending')
    throw new AppError('collab.invite_used', 409, 'Invite already used.')

  await db
    .update(tripCollaborators)
    .set({
      userId: acceptingUserId,
      status: 'accepted',
      acceptedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(tripCollaborators.inviteToken, inviteToken))

  return { tripId: collab.tripId }
}

export async function listCollaborators(
  db: Db,
  tripId: string,
  requesterId: string,
): Promise<(typeof tripCollaborators.$inferSelect)[]> {
  await verifyTripAccess(db, tripId, requesterId)
  return db.select().from(tripCollaborators).where(eq(tripCollaborators.tripId, tripId))
}

export async function removeCollaborator(
  db: Db,
  tripId: string,
  targetUserId: string,
  requesterId: string,
): Promise<void> {
  await verifyTripOwner(db, tripId, requesterId)
  await db
    .delete(tripCollaborators)
    .where(and(eq(tripCollaborators.tripId, tripId), eq(tripCollaborators.userId, targetUserId)))
}
