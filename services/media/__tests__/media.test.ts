import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest'
import Fastify, { type FastifyInstance } from 'fastify'
import { hash as bcryptHash } from 'bcryptjs'
import { eq, sql } from 'drizzle-orm'
import { createClient, otpAttempts, users, userSessions, trips, mediaAssets } from '@voyago/db'
import type { Db } from '@voyago/db'
import { AppError } from '@voyago/shared-types'
import { registerAuthModule, parseAuthEnv } from '@voyago/auth-service'
import { registerMediaModule } from '../src/index.js'
import { parseUrl } from '../src/url-parser.js'

// ---------------------------------------------------------------------------
// DB availability check (skip tests gracefully when no local Postgres)
// ---------------------------------------------------------------------------

const DB_URL = process.env['DATABASE_URL'] ?? 'postgresql://postgres:postgres@localhost:5432/voyago'

async function checkDb(): Promise<boolean> {
  const client = createClient(DB_URL)
  try {
    await client.execute(sql`SELECT 1`)
    return true
  } catch {
    return false
  }
}

const dbAvailable = await checkDb()

let db: Db
let app: FastifyInstance

beforeAll(async () => {
  if (!dbAvailable) return

  db = createClient(DB_URL)
  const authEnv = parseAuthEnv()

  app = Fastify({ logger: false })

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof AppError) {
      return reply.status(err.httpStatus).send({
        error: { code: err.code, message: err.userMessage },
        meta: { requestId: 'test' },
      })
    }
    return reply.status(500).send({
      error: { code: 'internal.unexpected', message: err.message },
      meta: { requestId: 'test' },
    })
  })

  app.decorateRequest('correlationId', 'test')
  const authModule = registerAuthModule(app, { db, env: authEnv })
  // Pass a dummy Redis URL — the worker will fail to connect silently (graceful fallback)
  registerMediaModule(app, {
    db,
    auth: authModule,
    redisUrl: process.env['REDIS_URL'] ?? 'redis://localhost:6379',
  })
  await app.ready()
})

afterAll(async () => {
  if (!dbAvailable) return
  await app.close()
})

const testUserIds: string[] = []
const testTripIds: string[] = []

afterEach(async () => {
  if (!dbAvailable) return
  try {
    for (const tripId of testTripIds) {
      await db.delete(mediaAssets).where(eq(mediaAssets.tripId, tripId))
      await db.delete(trips).where(eq(trips.id, tripId))
    }
    testTripIds.length = 0
    for (const userId of testUserIds) {
      await db.delete(userSessions).where(eq(userSessions.userId, userId))
      await db.delete(users).where(eq(users.id, userId))
    }
    testUserIds.length = 0
    await db.delete(otpAttempts).where(eq(otpAttempts.destination, 'media.test@voyago.dev'))
    await db.delete(otpAttempts).where(eq(otpAttempts.destination, 'media.other@voyago.dev'))
  } catch {
    testTripIds.length = 0
    testUserIds.length = 0
  }
})

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function insertOtp(params: {
  channel: 'phone' | 'email'
  destination: string
  code: string
}) {
  const codeHash = await bcryptHash(params.code, 10)
  const expiresAt = new Date(Date.now() + 5 * 60_000)
  const [otp] = await db
    .insert(otpAttempts)
    .values({
      channel: params.channel,
      destination: params.destination,
      codeHash,
      expiresAt,
      attemptsLeft: 3,
    })
    .returning()
  return otp!
}

async function loginUser(
  destination: string,
  code: string,
): Promise<{ userId: string; accessToken: string }> {
  const verify = await app.inject({
    method: 'POST',
    url: '/v1/auth/otp/verify',
    payload: { channel: 'email', destination, code },
  })
  expect(verify.statusCode).toBe(200)
  const { user, tokens } = verify.json().data as {
    user: { id: string }
    tokens: { access: string }
  }
  testUserIds.push(user.id)
  return { userId: user.id, accessToken: tokens.access }
}

// Direct DB insert — avoids a trip-service dependency in this test module
async function createTestTrip(userId: string): Promise<{ id: string }> {
  const [trip] = await db.insert(trips).values({ ownerId: userId, title: 'Test Trip' }).returning()
  testTripIds.push(trip!.id)
  return trip!
}

// ---------------------------------------------------------------------------
// URL parser unit tests (no DB needed)
// ---------------------------------------------------------------------------

describe('parseUrl', () => {
  it('parses Instagram reel URL', () => {
    const result = parseUrl('https://www.instagram.com/reel/ABC123def/')
    expect(result).toEqual({ source: 'instagram', sourceId: 'ABC123def' })
  })

  it('parses Instagram /p/ URL', () => {
    const result = parseUrl('https://www.instagram.com/p/XyZ789/')
    expect(result).toEqual({ source: 'instagram', sourceId: 'XyZ789' })
  })

  it('parses YouTube Shorts URL', () => {
    const result = parseUrl('https://www.youtube.com/shorts/dQw4w9WgXcQ')
    expect(result).toEqual({ source: 'youtube', sourceId: 'dQw4w9WgXcQ' })
  })

  it('parses YouTube watch URL', () => {
    const result = parseUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')
    expect(result).toEqual({ source: 'youtube', sourceId: 'dQw4w9WgXcQ' })
  })

  it('parses youtu.be URL', () => {
    const result = parseUrl('https://youtu.be/dQw4w9WgXcQ')
    expect(result).toEqual({ source: 'youtube', sourceId: 'dQw4w9WgXcQ' })
  })

  it('returns null for unsupported URL', () => {
    expect(parseUrl('https://tiktok.com/@user/video/123')).toBeNull()
    expect(parseUrl('https://example.com')).toBeNull()
    expect(parseUrl('not-a-url')).toBeNull()
  })
})

// ---------------------------------------------------------------------------
// API integration tests
// ---------------------------------------------------------------------------

describe.skipIf(!dbAvailable)('POST /v1/trips/:tripId/media', () => {
  it('creates a pending media row and returns 202', async () => {
    await insertOtp({ channel: 'email', destination: 'media.test@voyago.dev', code: '111111' })
    const { userId, accessToken } = await loginUser('media.test@voyago.dev', '111111')
    const trip = await createTestTrip(userId)

    const res = await app.inject({
      method: 'POST',
      url: `/v1/trips/${trip.id}/media`,
      headers: { Authorization: `Bearer ${accessToken}` },
      payload: { url: 'https://www.instagram.com/reel/ABC123def/' },
    })
    expect(res.statusCode).toBe(202)
    const media = res.json().data as { id: string; status: string; source: string }
    expect(media.status).toBe('pending')
    expect(media.source).toBe('instagram')
  })

  it('returns 400 for unsupported URL', async () => {
    await insertOtp({ channel: 'email', destination: 'media.test@voyago.dev', code: '222222' })
    const { userId, accessToken } = await loginUser('media.test@voyago.dev', '222222')
    const trip = await createTestTrip(userId)

    const res = await app.inject({
      method: 'POST',
      url: `/v1/trips/${trip.id}/media`,
      headers: { Authorization: `Bearer ${accessToken}` },
      payload: { url: 'https://tiktok.com/@user/video/123456' },
    })
    expect(res.statusCode).toBe(400)
    expect(res.json().error.code).toBe('media.url.unsupported')
  })

  it('returns 409 for duplicate URL in same trip', async () => {
    await insertOtp({ channel: 'email', destination: 'media.test@voyago.dev', code: '333333' })
    const { userId, accessToken } = await loginUser('media.test@voyago.dev', '333333')
    const trip = await createTestTrip(userId)

    const payload = { url: 'https://www.youtube.com/shorts/dQw4w9WgXcQ' }

    await app.inject({
      method: 'POST',
      url: `/v1/trips/${trip.id}/media`,
      headers: { Authorization: `Bearer ${accessToken}` },
      payload,
    })

    const res = await app.inject({
      method: 'POST',
      url: `/v1/trips/${trip.id}/media`,
      headers: { Authorization: `Bearer ${accessToken}` },
      payload,
    })
    expect(res.statusCode).toBe(409)
    expect(res.json().error.code).toBe('media.dup_in_trip')
  })

  it('returns 403 plan.limit.reels when free user adds 16th reel', async () => {
    await insertOtp({ channel: 'email', destination: 'media.test@voyago.dev', code: '444444' })
    const { userId, accessToken } = await loginUser('media.test@voyago.dev', '444444')
    const trip = await createTestTrip(userId)

    // Add 15 reels (max for free tier)
    for (let i = 0; i < 15; i++) {
      const res = await app.inject({
        method: 'POST',
        url: `/v1/trips/${trip.id}/media`,
        headers: { Authorization: `Bearer ${accessToken}` },
        payload: { url: `https://www.instagram.com/reel/REEL${i.toString().padStart(5, '0')}/` },
      })
      expect(res.statusCode).toBe(202)
    }

    // 16th should be blocked
    const res = await app.inject({
      method: 'POST',
      url: `/v1/trips/${trip.id}/media`,
      headers: { Authorization: `Bearer ${accessToken}` },
      payload: { url: 'https://www.instagram.com/reel/REEL99999/' },
    })
    expect(res.statusCode).toBe(403)
    expect(res.json().error.code).toBe('plan.limit.reels')
  })

  it('returns 401 without token', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/trips/00000000-0000-0000-0000-000000000000/media',
      payload: { url: 'https://www.instagram.com/reel/ABC/' },
    })
    expect(res.statusCode).toBe(401)
  })

  it('returns 404 for another user trip', async () => {
    await insertOtp({ channel: 'email', destination: 'media.test@voyago.dev', code: '545454' })
    const { userId: userIdA } = await loginUser('media.test@voyago.dev', '545454')
    const trip = await createTestTrip(userIdA)

    await insertOtp({ channel: 'email', destination: 'media.other@voyago.dev', code: '565656' })
    const { accessToken: tokenB } = await loginUser('media.other@voyago.dev', '565656')

    const res = await app.inject({
      method: 'POST',
      url: `/v1/trips/${trip.id}/media`,
      headers: { Authorization: `Bearer ${tokenB}` },
      payload: { url: 'https://www.instagram.com/reel/ABC123/' },
    })
    expect(res.statusCode).toBe(404)
  })
})

describe.skipIf(!dbAvailable)('GET /v1/trips/:tripId/media', () => {
  it('lists media for a trip', async () => {
    await insertOtp({ channel: 'email', destination: 'media.test@voyago.dev', code: '666666' })
    const { userId, accessToken } = await loginUser('media.test@voyago.dev', '666666')
    const trip = await createTestTrip(userId)

    await app.inject({
      method: 'POST',
      url: `/v1/trips/${trip.id}/media`,
      headers: { Authorization: `Bearer ${accessToken}` },
      payload: { url: 'https://www.youtube.com/shorts/aaa111bbb' },
    })

    const res = await app.inject({
      method: 'GET',
      url: `/v1/trips/${trip.id}/media`,
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    expect(res.statusCode).toBe(200)
    const items = res.json().data as unknown[]
    expect(items.length).toBe(1)
  })
})

describe.skipIf(!dbAvailable)('DELETE /v1/trips/:tripId/media/:mediaId', () => {
  it('deletes media and removes it from list', async () => {
    await insertOtp({ channel: 'email', destination: 'media.test@voyago.dev', code: '777777' })
    const { userId, accessToken } = await loginUser('media.test@voyago.dev', '777777')
    const trip = await createTestTrip(userId)

    const add = await app.inject({
      method: 'POST',
      url: `/v1/trips/${trip.id}/media`,
      headers: { Authorization: `Bearer ${accessToken}` },
      payload: { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
    })
    const mediaId = (add.json().data as { id: string }).id

    const del = await app.inject({
      method: 'DELETE',
      url: `/v1/trips/${trip.id}/media/${mediaId}`,
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    expect(del.statusCode).toBe(204)

    const list = await app.inject({
      method: 'GET',
      url: `/v1/trips/${trip.id}/media`,
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    expect((list.json().data as unknown[]).length).toBe(0)
  })
})

describe.skipIf(!dbAvailable)('POST /v1/trips/:tripId/media/bulk', () => {
  it('accepts valid URLs and rejects unsupported ones', async () => {
    await insertOtp({ channel: 'email', destination: 'media.test@voyago.dev', code: '888888' })
    const { userId, accessToken } = await loginUser('media.test@voyago.dev', '888888')
    const trip = await createTestTrip(userId)

    const res = await app.inject({
      method: 'POST',
      url: `/v1/trips/${trip.id}/media/bulk`,
      headers: { Authorization: `Bearer ${accessToken}` },
      payload: {
        urls: [
          'https://www.instagram.com/reel/BULK001/',
          'https://www.youtube.com/shorts/BULK002YT',
          'https://tiktok.com/@x/video/999',
        ],
      },
    })
    expect(res.statusCode).toBe(202)
    const { accepted, rejected } = res.json().data as {
      accepted: unknown[]
      rejected: { url: string; reason: string }[]
    }
    expect(accepted.length).toBe(2)
    expect(rejected.length).toBe(1)
    expect(rejected[0]?.reason).toBe('media.url.unsupported')
  })
})

describe.skipIf(!dbAvailable)('POST /v1/trips/:tripId/media/:mediaId/retry', () => {
  it('re-queues a failed media row', async () => {
    await insertOtp({ channel: 'email', destination: 'media.test@voyago.dev', code: '909090' })
    const { userId, accessToken } = await loginUser('media.test@voyago.dev', '909090')
    const trip = await createTestTrip(userId)

    const add = await app.inject({
      method: 'POST',
      url: `/v1/trips/${trip.id}/media`,
      headers: { Authorization: `Bearer ${accessToken}` },
      payload: { url: 'https://www.instagram.com/reel/RETRYTEST/' },
    })
    const mediaId = (add.json().data as { id: string }).id

    // Manually mark as failed in DB
    await db
      .update(mediaAssets)
      .set({ status: 'failed', failureReason: 'simulated failure' })
      .where(eq(mediaAssets.id, mediaId))

    const retry = await app.inject({
      method: 'POST',
      url: `/v1/trips/${trip.id}/media/${mediaId}/retry`,
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    expect(retry.statusCode).toBe(202)
    expect(retry.json().data.status).toBe('pending')
  })

  it('returns 409 when retrying non-failed media', async () => {
    await insertOtp({ channel: 'email', destination: 'media.test@voyago.dev', code: '919191' })
    const { userId, accessToken } = await loginUser('media.test@voyago.dev', '919191')
    const trip = await createTestTrip(userId)

    const add = await app.inject({
      method: 'POST',
      url: `/v1/trips/${trip.id}/media`,
      headers: { Authorization: `Bearer ${accessToken}` },
      payload: { url: 'https://www.instagram.com/reel/RETRYNOTFAILED/' },
    })
    const mediaId = (add.json().data as { id: string }).id

    const retry = await app.inject({
      method: 'POST',
      url: `/v1/trips/${trip.id}/media/${mediaId}/retry`,
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    expect(retry.statusCode).toBe(409)
    expect(retry.json().error.code).toBe('media.not_failed')
  })
})
