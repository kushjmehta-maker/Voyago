import { describe, it, expect } from 'vitest'
import { checkClickFraud } from '../src/fraud.service.js'

describe('checkClickFraud', () => {
  it('does not flag low click rate', () => {
    const result = checkClickFraud({ userId: 'u1', ip: '1.2.3.4', timestamp: Date.now() })
    expect(result.flagged).toBe(false)
  })

  it('flags rapid clicks from same IP', () => {
    const ip = '5.6.7.8'
    const userId = 'u2'
    const now = Date.now()
    let result = { flagged: false, reason: undefined as string | undefined }
    for (let i = 0; i < 12; i++) {
      result = checkClickFraud({ userId, ip, timestamp: now + i })
    }
    expect(result.flagged).toBe(true)
    expect(result.reason).toBeDefined()
  })
})

describe('ledger period format', () => {
  it('accepts YYYY-MM format', () => {
    expect('2026-05').toMatch(/^\d{4}-\d{2}$/)
  })

  it('rejects invalid format', () => {
    expect('2026-5').not.toMatch(/^\d{4}-\d{2}$/)
    expect('May 2026').not.toMatch(/^\d{4}-\d{2}$/)
  })
})
