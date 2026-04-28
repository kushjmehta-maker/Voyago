import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['**/__tests__/**/*.test.ts'],
    exclude: ['**/dist/**', '**/node_modules/**'],
    env: {
      DATABASE_URL:
        process.env['DATABASE_URL'] ?? 'postgresql://postgres:postgres@localhost:5432/voyago',
      REDIS_URL: process.env['REDIS_URL'] ?? 'redis://localhost:6379',
      JWT_SECRET:
        process.env['JWT_SECRET'] ??
        'test-secret-that-is-at-least-sixty-four-characters-long-for-tests!!',
      JWT_ACCESS_TTL_SECONDS: '900',
      JWT_REFRESH_TTL_SECONDS: '2592000',
      OTP_TEST_BYPASS_DESTINATIONS: '+10000000000,test@voyago.dev',
      OTP_RATE_LIMIT_PER_HOUR: '5',
      NODE_ENV: 'development',
    },
  },
})
