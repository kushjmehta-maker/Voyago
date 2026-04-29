import { describe, it, expect } from 'vitest'
import { createBreaker } from '../src/index.js'

describe('createBreaker', () => {
  it('executes successful function', async () => {
    const breaker = createBreaker(async (x: number) => x * 2, { name: 'test-ok', timeout: 1000 })
    const result = await breaker.fire(5)
    expect(result).toBe(10)
  })

  it('propagates error on failure', async () => {
    const breaker = createBreaker(
      async () => {
        throw new Error('boom')
      },
      { name: 'test-fail', timeout: 1000 },
    )
    await expect(breaker.fire()).rejects.toThrow()
  })
})
