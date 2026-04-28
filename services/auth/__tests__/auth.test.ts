import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest'
import Fastify, { type FastifyInstance } from 'fastify'
import { hash as bcryptHash } from 'bcryptjs'
import { eq, sql } from 'drizzle-orm'
import { createClient, otpAttempts, users, userSessions } from '@voyago/db'
import type { Db } from '@voyago/db'
import { AppError } from '@voyago/shared-types'
import { registerAuthModule, parseAuthEnv } from '../src/index.js'

const DB_URL = process.env['DATABASE_URL'] ?? 'postgresql://postgres:postgres@localhost:5432/voyago'

// Check DB reachability at module load time (TLA) so describe.skipIf can use it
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
  registerAuthModule(app, { db, env: authEnv })
  await app.ready()
})

afterAll(async () => {
  if (!dbAvailable) return
  await app.close()
})

const testUsers: string[] = []
afterEach(async () => {
  if (!dbAvailable) return
  try {
    for (const userId of testUsers) {
      await db.delete(userSessions).where(eq(userSessions.userId, userId))
      await db.delete(users).where(eq(users.id, userId))
    }
    testUsers.length = 0
    await db.delete(otpAttempts).where(eq(otpAttempts.destination, '+10000000000'))
    await db.delete(otpAttempts).where(eq(otpAttempts.destination, 'test@voyago.dev'))
  } catch {
    testUsers.length = 0
  }
})

async function insertOtp(params: {
  channel: 'phone' | 'email'
  destination: string
  code: string
  ttlMs?: number
  attemptsLeft?: number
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
      attemptsLeft: (params.attemptsLeft ?? 3) as 1 | 2 | 3,
    })
    .returning()
  return otp!
}

describe.skipIf(!dbAvailable)('POST /v1/auth/otp/request', () => {
  it('returns 200 for bypass destination', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/auth/otp/request',
      payload: { channel: 'phone', destination: '+10000000000' },
    })
    expect(res.statusCode).toBe(200)
    const body = res.json() as { data: { expires_at: string; attempts_left: number } }
    expect(body.data.expires_at).toBeTruthy()
    expect(body.data.attempts_left).toBe(3)
  })

  it('returns 400 for invalid body', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/auth/otp/request',
      payload: { channel: 'invalid', destination: 'x' },
    })
    expect(res.statusCode).toBe(400)
    expect(res.json().error.code).toBe('validation.invalid')
  })
})

describe.skipIf(!dbAvailable)('POST /v1/auth/otp/verify', () => {
  it('creates a new user and returns tokens', async () => {
    await insertOtp({ channel: 'phone', destination: '+10000000000', code: '112233' })

    const res = await app.inject({
      method: 'POST',
      url: '/v1/auth/otp/verify',
      payload: { channel: 'phone', destination: '+10000000000', code: '112233' },
    })
    expect(res.statusCode).toBe(200)
    const body = res.json() as {
      data: {
        user: { id: string; plan: string; isNew: boolean }
        tokens: { access: string; refresh: string }
      }
    }
    expect(body.data.user.plan).toBe('free')
    expect(body.data.user.isNew).toBe(true)
    expect(typeof body.data.tokens.access).toBe('string')
    expect(body.data.tokens.refresh).toMatch(/^rt_/)
    testUsers.push(body.data.user.id)
  })

  it('returns existing user on second verify', async () => {
    await insertOtp({ channel: 'phone', destination: '+10000000000', code: '999888' })
    const first = await app.inject({
      method: 'POST',
      url: '/v1/auth/otp/verify',
      payload: { channel: 'phone', destination: '+10000000000', code: '999888' },
    })
    const firstUser = first.json().data.user as { id: string }
    testUsers.push(firstUser.id)

    await insertOtp({ channel: 'phone', destination: '+10000000000', code: '777666' })
    const second = await app.inject({
      method: 'POST',
      url: '/v1/auth/otp/verify',
      payload: { channel: 'phone', destination: '+10000000000', code: '777666' },
    })
    expect(second.statusCode).toBe(200)
    const secondUser = second.json().data.user as { id: string; isNew: boolean }
    expect(secondUser.id).toBe(firstUser.id)
    expect(secondUser.isNew).toBe(false)
  })

  it('returns auth.otp.invalid for wrong code', async () => {
    await insertOtp({ channel: 'phone', destination: '+10000000000', code: '555444' })
    const res = await app.inject({
      method: 'POST',
      url: '/v1/auth/otp/verify',
      payload: { channel: 'phone', destination: '+10000000000', code: '000000' },
    })
    expect(res.statusCode).toBe(401)
    expect(res.json().error.code).toBe('auth.otp.invalid')
  })

  it('returns auth.otp.locked after 3 wrong attempts', async () => {
    await insertOtp({
      channel: 'phone',
      destination: '+10000000000',
      code: '333222',
      attemptsLeft: 1,
    })
    const res = await app.inject({
      method: 'POST',
      url: '/v1/auth/otp/verify',
      payload: { channel: 'phone', destination: '+10000000000', code: '000000' },
    })
    expect(res.statusCode).toBe(401)
    expect(res.json().error.code).toBe('auth.otp.locked')
  })
})

describe.skipIf(!dbAvailable)('GET /v1/me', () => {
  it('returns user for valid token', async () => {
    await insertOtp({ channel: 'email', destination: 'test@voyago.dev', code: '424242' })
    const verify = await app.inject({
      method: 'POST',
      url: '/v1/auth/otp/verify',
      payload: { channel: 'email', destination: 'test@voyago.dev', code: '424242' },
    })
    const { user, tokens } = verify.json().data as {
      user: { id: string }
      tokens: { access: string }
    }
    testUsers.push(user.id)

    const me = await app.inject({
      method: 'GET',
      url: '/v1/me',
      headers: { Authorization: `Bearer ${tokens.access}` },
    })
    expect(me.statusCode).toBe(200)
    const meBody = me.json().data as { id: string; plan: string; profile: unknown }
    expect(meBody.id).toBe(user.id)
    expect(meBody.plan).toBe('free')
    expect(meBody.profile).toBeTruthy()
  })

  it('returns 401 without token', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/me' })
    expect(res.statusCode).toBe(401)
    expect(res.json().error.code).toBe('auth.missing')
  })

  it('returns 401 with invalid token', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v1/me',
      headers: { Authorization: 'Bearer not.a.real.token' },
    })
    expect(res.statusCode).toBe(401)
    expect(res.json().error.code).toBe('auth.invalid')
  })
})

describe.skipIf(!dbAvailable)('POST /v1/auth/refresh', () => {
  it('rotates refresh token and old token is revoked', async () => {
    await insertOtp({ channel: 'email', destination: 'test@voyago.dev', code: '131313' })
    const verify = await app.inject({
      method: 'POST',
      url: '/v1/auth/otp/verify',
      payload: { channel: 'email', destination: 'test@voyago.dev', code: '131313' },
    })
    const { user, tokens } = verify.json().data as {
      user: { id: string }
      tokens: { access: string; refresh: string }
    }
    testUsers.push(user.id)

    const refresh = await app.inject({
      method: 'POST',
      url: '/v1/auth/refresh',
      payload: { refresh: tokens.refresh },
    })
    expect(refresh.statusCode).toBe(200)
    const newTokens = refresh.json().data.tokens as { refresh: string }
    expect(newTokens.refresh).not.toBe(tokens.refresh)

    const retry = await app.inject({
      method: 'POST',
      url: '/v1/auth/refresh',
      payload: { refresh: tokens.refresh },
    })
    expect(retry.statusCode).toBe(401)
    expect(retry.json().error.code).toBe('auth.session.expired')
  })
})

describe.skipIf(!dbAvailable)('GET /v1/me/sessions', () => {
  it('returns active sessions including current', async () => {
    await insertOtp({ channel: 'email', destination: 'test@voyago.dev', code: '787878' })
    const verify = await app.inject({
      method: 'POST',
      url: '/v1/auth/otp/verify',
      payload: { channel: 'email', destination: 'test@voyago.dev', code: '787878' },
    })
    const { user, tokens } = verify.json().data as {
      user: { id: string }
      tokens: { access: string }
    }
    testUsers.push(user.id)

    const res = await app.inject({
      method: 'GET',
      url: '/v1/me/sessions',
      headers: { Authorization: `Bearer ${tokens.access}` },
    })
    expect(res.statusCode).toBe(200)
    const sessions = res.json().data as Array<{ id: string; isCurrent: boolean }>
    expect(sessions.length).toBeGreaterThanOrEqual(1)
    expect(sessions.some((s) => s.isCurrent)).toBe(true)
  })
})
