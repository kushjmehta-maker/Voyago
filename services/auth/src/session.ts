import { hash as bcryptHash, compare as bcryptCompare } from 'bcryptjs'
import { eq, and, isNull, gt } from 'drizzle-orm'
import type { Db, UserSession } from '@voyago/db'
import { userSessions } from '@voyago/db'
import { AppError } from '@voyago/shared-types'
import { generateRefreshToken } from './jwt.js'

const BCRYPT_ROUNDS = 10

export async function createSession(
  db: Db,
  params: {
    userId: string
    deviceId: string | undefined
    userAgent: string | undefined
    ip: string | undefined
    refreshTtlSeconds: number
  },
): Promise<{ session: UserSession; refreshToken: string }> {
  const refreshToken = generateRefreshToken()
  const tokenHash = await bcryptHash(refreshToken, BCRYPT_ROUNDS)
  const expiresAt = new Date(Date.now() + params.refreshTtlSeconds * 1000)

  const [session] = await db
    .insert(userSessions)
    .values({
      userId: params.userId,
      refreshTokenHash: tokenHash,
      deviceId: params.deviceId,
      userAgent: params.userAgent,
      ip: params.ip,
      expiresAt,
    })
    .returning()

  return { session: session!, refreshToken }
}

export async function rotateSession(
  db: Db,
  params: {
    refreshToken: string
    userAgent: string | undefined
    ip: string | undefined
    refreshTtlSeconds: number
  },
): Promise<{ newSession: UserSession; newRefreshToken: string; userId: string }> {
  const now = new Date()

  // Find all active sessions and check the provided token against each hash
  // (index on refresh_token_hash means this is efficient)
  const activeSessions = await db
    .select()
    .from(userSessions)
    .where(and(isNull(userSessions.revokedAt), gt(userSessions.expiresAt, now)))

  let matched: UserSession | undefined
  for (const s of activeSessions) {
    const ok = await bcryptCompare(params.refreshToken, s.refreshTokenHash)
    if (ok) {
      matched = s
      break
    }
  }

  if (!matched) {
    throw new AppError('auth.session.expired', 401, 'Session not found or expired.')
  }

  // Revoke old session and link to new one
  const newRefreshToken = generateRefreshToken()
  const newHash = await bcryptHash(newRefreshToken, BCRYPT_ROUNDS)
  const newExpiresAt = new Date(Date.now() + params.refreshTtlSeconds * 1000)

  const [newSession] = await db
    .insert(userSessions)
    .values({
      userId: matched.userId,
      refreshTokenHash: newHash,
      deviceId: matched.deviceId,
      userAgent: params.userAgent ?? matched.userAgent ?? null,
      ip: params.ip ?? matched.ip ?? null,
      expiresAt: newExpiresAt,
    })
    .returning()

  await db
    .update(userSessions)
    .set({ revokedAt: now, rotatedTo: newSession!.id })
    .where(eq(userSessions.id, matched.id))

  return { newSession: newSession!, newRefreshToken, userId: matched.userId }
}

export async function revokeSession(db: Db, refreshToken: string): Promise<void> {
  const now = new Date()
  const activeSessions = await db
    .select()
    .from(userSessions)
    .where(and(isNull(userSessions.revokedAt), gt(userSessions.expiresAt, now)))

  for (const s of activeSessions) {
    const ok = await bcryptCompare(refreshToken, s.refreshTokenHash)
    if (ok) {
      await db.update(userSessions).set({ revokedAt: now }).where(eq(userSessions.id, s.id))
      return
    }
  }
  // Silently succeed if token not found (idempotent logout)
}

export async function revokeSessionById(db: Db, sessionId: string, userId: string): Promise<void> {
  await db
    .update(userSessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(userSessions.id, sessionId), eq(userSessions.userId, userId)))
}

export async function listActiveSessions(db: Db, userId: string): Promise<UserSession[]> {
  const now = new Date()
  return db
    .select()
    .from(userSessions)
    .where(
      and(
        eq(userSessions.userId, userId),
        isNull(userSessions.revokedAt),
        gt(userSessions.expiresAt, now),
      ),
    )
    .orderBy(userSessions.lastUsedAt)
}

export async function getSessionByToken(
  db: Db,
  refreshToken: string,
): Promise<UserSession | undefined> {
  const now = new Date()
  const active = await db
    .select()
    .from(userSessions)
    .where(and(isNull(userSessions.revokedAt), gt(userSessions.expiresAt, now)))

  for (const s of active) {
    const ok = await bcryptCompare(refreshToken, s.refreshTokenHash)
    if (ok) return s
  }
  return undefined
}
