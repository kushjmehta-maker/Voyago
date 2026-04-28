import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest'
import Fastify, { type FastifyInstance } from 'fastify'
import { hash as bcryptHash } from 'bcryptjs'
import { eq, sql } from 'drizzle-orm'
import {
  createClient,
  otpAttempts,
  users,
  userSessions,
  trips,
  tripDays,
  tripItems,
} from '@voyago/db'
import type { Db } from '@voyago/db'
import { AppError } from '@voyago/shared-types'
import { registerAuthModule, parseAuthEnv } from '@voyago/auth-service'
import { registerTripModule } from '../src/index.js'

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
  registerTripModule(app, { db, auth: authModule })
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
      await db.delete(tripItems).where(eq(tripItems.tripId, tripId))
      await db.delete(tripDays).where(eq(tripDays.tripId, tripId))
      await db.delete(trips).where(eq(trips.id, tripId))
    }
    testTripIds.length = 0
    for (const userId of testUserIds) {
      await db.delete(userSessions).where(eq(userSessions.userId, userId))
      await db.delete(users).where(eq(users.id, userId))
    }
    testUserIds.length = 0
    await db.delete(otpAttempts).where(eq(otpAttempts.destination, '+10000000000'))
    await db.delete(otpAttempts).where(eq(otpAttempts.destination, 'trip.test@voyago.dev'))
    await db.delete(otpAttempts).where(eq(otpAttempts.destination, 'trip.other@voyago.dev'))
  } catch {
    testTripIds.length = 0
    testUserIds.length = 0
  }
})

async function insertOtp(params: {
  channel: 'phone' | 'email'
  destination: string
  code: string
  ttlMs?: number
}) {
  const codeHash = await bcryptHash(params.code, 10)
  const expiresAt = new Date(Date.now() + (params.ttlMs ?? 5 * 60_000))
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

async function createTestTrip(
  accessToken: string,
  payload?: object,
): Promise<{ id: string; state: string }> {
  const res = await app.inject({
    method: 'POST',
    url: '/v1/trips',
    headers: { Authorization: `Bearer ${accessToken}` },
    payload: payload ?? { title: 'Test Trip' },
  })
  expect(res.statusCode).toBe(201)
  const trip = res.json().data as { id: string; state: string }
  testTripIds.push(trip.id)
  return trip
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe.skipIf(!dbAvailable)('POST /v1/trips', () => {
  it('creates a draft trip and returns 201', async () => {
    await insertOtp({ channel: 'email', destination: 'trip.test@voyago.dev', code: '111111' })
    const { accessToken } = await loginUser('trip.test@voyago.dev', '111111')

    const res = await app.inject({
      method: 'POST',
      url: '/v1/trips',
      headers: { Authorization: `Bearer ${accessToken}` },
      payload: { title: 'Goa Trip', destination: 'Goa', pace: 'balanced' },
    })
    expect(res.statusCode).toBe(201)
    const trip = res.json().data as { id: string; state: string; title: string; ownerId: string }
    expect(trip.state).toBe('draft')
    expect(trip.title).toBe('Goa Trip')
    testTripIds.push(trip.id)
  })

  it('returns 400 for invalid body', async () => {
    await insertOtp({ channel: 'email', destination: 'trip.test@voyago.dev', code: '222222' })
    const { accessToken } = await loginUser('trip.test@voyago.dev', '222222')

    const res = await app.inject({
      method: 'POST',
      url: '/v1/trips',
      headers: { Authorization: `Bearer ${accessToken}` },
      payload: { startDate: '2026-05-10', endDate: '2026-05-01' }, // end < start
    })
    expect(res.statusCode).toBe(400)
    expect(res.json().error.code).toBe('validation.invalid')
  })

  it('returns 403 plan.limit.trips when free user exceeds 3 trips', async () => {
    await insertOtp({ channel: 'email', destination: 'trip.test@voyago.dev', code: '333333' })
    const { accessToken } = await loginUser('trip.test@voyago.dev', '333333')

    // Create 3 trips (up to limit)
    for (let i = 0; i < 3; i++) {
      await createTestTrip(accessToken, { title: `Trip ${i + 1}` })
    }

    // 4th trip should be blocked
    const res = await app.inject({
      method: 'POST',
      url: '/v1/trips',
      headers: { Authorization: `Bearer ${accessToken}` },
      payload: { title: 'Over limit' },
    })
    expect(res.statusCode).toBe(403)
    expect(res.json().error.code).toBe('plan.limit.trips')
  })

  it('returns 401 without token', async () => {
    const res = await app.inject({ method: 'POST', url: '/v1/trips', payload: {} })
    expect(res.statusCode).toBe(401)
  })
})

describe.skipIf(!dbAvailable)('GET /v1/trips', () => {
  it('lists trips ordered by recently updated', async () => {
    await insertOtp({ channel: 'email', destination: 'trip.test@voyago.dev', code: '444444' })
    const { accessToken } = await loginUser('trip.test@voyago.dev', '444444')

    const t1 = await createTestTrip(accessToken, { title: 'Trip A' })
    const t2 = await createTestTrip(accessToken, { title: 'Trip B' })

    const res = await app.inject({
      method: 'GET',
      url: '/v1/trips',
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    expect(res.statusCode).toBe(200)
    const items = res.json().data as Array<{ id: string; title: string }>
    expect(items.length).toBeGreaterThanOrEqual(2)
    // Trip B was created last, so should appear first
    const ids = items.map((i) => i.id)
    expect(ids.indexOf(t2.id)).toBeLessThan(ids.indexOf(t1.id))
  })
})

describe.skipIf(!dbAvailable)('GET /v1/trips/:tripId', () => {
  it('returns trip with days and items', async () => {
    await insertOtp({ channel: 'email', destination: 'trip.test@voyago.dev', code: '555555' })
    const { accessToken } = await loginUser('trip.test@voyago.dev', '555555')

    const trip = await createTestTrip(accessToken, { title: 'Detail Trip' })

    const res = await app.inject({
      method: 'GET',
      url: `/v1/trips/${trip.id}`,
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    expect(res.statusCode).toBe(200)
    const data = res.json().data as { id: string; title: string; days: unknown[] }
    expect(data.id).toBe(trip.id)
    expect(data.title).toBe('Detail Trip')
    expect(Array.isArray(data.days)).toBe(true)
  })

  it("returns 404 for another user's trip (RLS enforcement)", async () => {
    await insertOtp({ channel: 'email', destination: 'trip.test@voyago.dev', code: '656565' })
    const { accessToken: tokenA } = await loginUser('trip.test@voyago.dev', '656565')
    const trip = await createTestTrip(tokenA, { title: 'User A Trip' })

    // Log in as a different user
    await insertOtp({ channel: 'email', destination: 'trip.other@voyago.dev', code: '676767' })
    const { accessToken: tokenB } = await loginUser('trip.other@voyago.dev', '676767')

    const res = await app.inject({
      method: 'GET',
      url: `/v1/trips/${trip.id}`,
      headers: { Authorization: `Bearer ${tokenB}` },
    })
    expect(res.statusCode).toBe(404)
    expect(res.json().error.code).toBe('trip.not_found')
  })
})

describe.skipIf(!dbAvailable)('PATCH /v1/trips/:tripId', () => {
  it('updates title', async () => {
    await insertOtp({ channel: 'email', destination: 'trip.test@voyago.dev', code: '777777' })
    const { accessToken } = await loginUser('trip.test@voyago.dev', '777777')
    const trip = await createTestTrip(accessToken, { title: 'Old Title' })

    const res = await app.inject({
      method: 'PATCH',
      url: `/v1/trips/${trip.id}`,
      headers: { Authorization: `Bearer ${accessToken}` },
      payload: { title: 'New Title' },
    })
    expect(res.statusCode).toBe(200)
    expect(res.json().data.title).toBe('New Title')
  })

  it('materializes trip_days.date when startDate is patched', async () => {
    await insertOtp({ channel: 'email', destination: 'trip.test@voyago.dev', code: '888888' })
    const { accessToken } = await loginUser('trip.test@voyago.dev', '888888')
    const trip = await createTestTrip(accessToken, { title: 'Dated Trip' })

    // Add a day
    const dayRes = await app.inject({
      method: 'POST',
      url: `/v1/trips/${trip.id}/days`,
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    expect(dayRes.statusCode).toBe(201)

    // Patch startDate
    const patchRes = await app.inject({
      method: 'PATCH',
      url: `/v1/trips/${trip.id}`,
      headers: { Authorization: `Bearer ${accessToken}` },
      payload: { startDate: '2026-06-01' },
    })
    expect(patchRes.statusCode).toBe(200)

    // Verify day has the materialized date
    const getRes = await app.inject({
      method: 'GET',
      url: `/v1/trips/${trip.id}`,
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    const days = getRes.json().data.days as Array<{ dayIndex: number; date: string }>
    expect(days[0]?.date).toBe('2026-06-01')
  })
})

describe.skipIf(!dbAvailable)('DELETE /v1/trips/:tripId', () => {
  it('soft deletes and trip disappears from list', async () => {
    await insertOtp({ channel: 'email', destination: 'trip.test@voyago.dev', code: '121212' })
    const { accessToken } = await loginUser('trip.test@voyago.dev', '121212')
    const trip = await createTestTrip(accessToken, { title: 'To Delete' })

    const del = await app.inject({
      method: 'DELETE',
      url: `/v1/trips/${trip.id}`,
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    expect(del.statusCode).toBe(204)

    const get = await app.inject({
      method: 'GET',
      url: `/v1/trips/${trip.id}`,
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    expect(get.statusCode).toBe(404)
  })
})

describe.skipIf(!dbAvailable)('POST /v1/trips/:tripId/archive', () => {
  it('advances trip to archived state', async () => {
    await insertOtp({ channel: 'email', destination: 'trip.test@voyago.dev', code: '232323' })
    const { accessToken } = await loginUser('trip.test@voyago.dev', '232323')
    const trip = await createTestTrip(accessToken)

    const res = await app.inject({
      method: 'POST',
      url: `/v1/trips/${trip.id}/archive`,
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    expect(res.statusCode).toBe(200)
    expect(res.json().data.state).toBe('archived')
  })

  it('returns 409 trip.illegal_state on invalid transition (archived → archive)', async () => {
    await insertOtp({ channel: 'email', destination: 'trip.test@voyago.dev', code: '343434' })
    const { accessToken } = await loginUser('trip.test@voyago.dev', '343434')
    const trip = await createTestTrip(accessToken)

    // Archive once
    await app.inject({
      method: 'POST',
      url: `/v1/trips/${trip.id}/archive`,
      headers: { Authorization: `Bearer ${accessToken}` },
    })

    // Try to archive again
    const res = await app.inject({
      method: 'POST',
      url: `/v1/trips/${trip.id}/archive`,
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    expect(res.statusCode).toBe(409)
    expect(res.json().error.code).toBe('trip.illegal_state')
  })
})

describe.skipIf(!dbAvailable)('Trip days and items', () => {
  it('add day, add 3 items, patch position, delete item', async () => {
    await insertOtp({ channel: 'email', destination: 'trip.test@voyago.dev', code: '454545' })
    const { accessToken } = await loginUser('trip.test@voyago.dev', '454545')
    const trip = await createTestTrip(accessToken, { title: 'Items Trip' })

    // Add a day
    const dayRes = await app.inject({
      method: 'POST',
      url: `/v1/trips/${trip.id}/days`,
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    expect(dayRes.statusCode).toBe(201)
    const day = dayRes.json().data as { id: string }

    // Add 3 items
    const itemIds: string[] = []
    for (const title of ['Item A', 'Item B', 'Item C']) {
      const r = await app.inject({
        method: 'POST',
        url: `/v1/trips/${trip.id}/items`,
        headers: { Authorization: `Bearer ${accessToken}` },
        payload: { dayId: day.id, kind: 'note', title },
      })
      expect(r.statusCode).toBe(201)
      itemIds.push((r.json().data as { id: string }).id)
    }

    // GET trip — should have 3 items
    const getRes = await app.inject({
      method: 'GET',
      url: `/v1/trips/${trip.id}`,
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    const dayData = (getRes.json().data as { days: Array<{ id: string; items: unknown[] }> })
      .days[0]
    expect(dayData?.items.length).toBe(3)

    // Patch item position
    const patchRes = await app.inject({
      method: 'PATCH',
      url: `/v1/trips/${trip.id}/items/${itemIds[0]}`,
      headers: { Authorization: `Bearer ${accessToken}` },
      payload: { title: 'Item A Updated', pinned: true },
    })
    expect(patchRes.statusCode).toBe(200)
    expect(patchRes.json().data.title).toBe('Item A Updated')

    // Delete one item
    const delRes = await app.inject({
      method: 'DELETE',
      url: `/v1/trips/${trip.id}/items/${itemIds[2]}`,
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    expect(delRes.statusCode).toBe(204)

    // GET trip — should now have 2 items
    const afterDel = await app.inject({
      method: 'GET',
      url: `/v1/trips/${trip.id}`,
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    const dayAfter = afterDel.json().data as {
      totalItems: number
      days: Array<{ items: unknown[] }>
    }
    expect(dayAfter.totalItems).toBe(2)
    expect(dayAfter.days[0]?.items.length).toBe(2)
  })
})
