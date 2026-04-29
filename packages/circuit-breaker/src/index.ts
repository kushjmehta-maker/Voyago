import CircuitBreaker from 'opossum'

export interface BreakerOptions {
  timeout?: number // ms before action is considered timed out, default 10000
  errorThresholdPercentage?: number // error % to open circuit, default 50
  resetTimeout?: number // ms to wait before trying half-open, default 30000
  name: string
}

type AsyncFn<TArgs extends unknown[], TResult> = (...args: TArgs) => Promise<TResult>

export function createBreaker<TArgs extends unknown[], TResult>(
  fn: AsyncFn<TArgs, TResult>,
  options: BreakerOptions,
): CircuitBreaker<TArgs, TResult> {
  const breaker = new CircuitBreaker(fn, {
    timeout: options.timeout ?? 10_000,
    errorThresholdPercentage: options.errorThresholdPercentage ?? 50,
    resetTimeout: options.resetTimeout ?? 30_000,
    name: options.name,
    volumeThreshold: 5,
  })

  breaker.on('open', () => {
    // eslint-disable-next-line no-console
    console.warn(`[circuit-breaker] ${options.name} OPEN — calls will fail fast`)
  })
  breaker.on('halfOpen', () => {
    // eslint-disable-next-line no-console
    console.info(`[circuit-breaker] ${options.name} HALF-OPEN — testing recovery`)
  })
  breaker.on('close', () => {
    // eslint-disable-next-line no-console
    console.info(`[circuit-breaker] ${options.name} CLOSED — normal operation`)
  })

  return breaker
}

export { CircuitBreaker }
