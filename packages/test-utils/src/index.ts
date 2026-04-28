import { randomUUID } from 'node:crypto'

export function createTestCorrelationId(): string {
  return `test-${randomUUID()}`
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
