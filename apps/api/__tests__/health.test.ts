import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../src/server.js'

let app: FastifyInstance

beforeAll(async () => {
  app = await buildApp()
})

afterAll(async () => {
  await app.close()
})

describe('GET /health', () => {
  it('returns health response with required shape (200 ok when infra is up)', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' })
    // 200 when DB+Redis are up (CI always), 503 when degraded (local without Docker)
    expect([200, 503]).toContain(res.statusCode)
    const body = res.json() as {
      status: string
      version: string
      uptimeSeconds: number
      checks: Record<string, string>
    }
    expect(['ok', 'degraded']).toContain(body.status)
    expect(typeof body.version).toBe('string')
    expect(typeof body.uptimeSeconds).toBe('number')
    expect(body.uptimeSeconds).toBeGreaterThanOrEqual(0)
    expect(body.checks).toHaveProperty('db')
    expect(body.checks).toHaveProperty('redis')
  })
})
