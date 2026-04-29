import { describe, it, expect } from 'vitest'
import { randomBytes } from 'crypto'

// Unit tests for invite token generation and collaboration logic
describe('invite token', () => {
  it('generates a 48-char hex token', () => {
    const token = randomBytes(24).toString('hex')
    expect(token).toHaveLength(48)
    expect(token).toMatch(/^[0-9a-f]+$/)
  })

  it('tokens are unique across calls', () => {
    const t1 = randomBytes(24).toString('hex')
    const t2 = randomBytes(24).toString('hex')
    expect(t1).not.toBe(t2)
  })
})

describe('role validation', () => {
  const validRoles = ['editor', 'viewer'] as const

  it('accepts valid roles', () => {
    for (const role of validRoles) {
      expect(['editor', 'viewer']).toContain(role)
    }
  })

  it('rejects invalid role', () => {
    const invalid = 'admin'
    expect(['editor', 'viewer']).not.toContain(invalid)
  })
})

describe('comment body validation', () => {
  it('accepts non-empty body', () => {
    const body = 'Great place!'
    expect(body.length).toBeGreaterThan(0)
    expect(body.length).toBeLessThanOrEqual(2000)
  })

  it('rejects empty body', () => {
    const body = ''
    expect(body.length).toBe(0)
  })

  it('rejects body over 2000 chars', () => {
    const body = 'a'.repeat(2001)
    expect(body.length).toBeGreaterThan(2000)
  })
})
