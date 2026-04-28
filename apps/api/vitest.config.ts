import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['**/__tests__/**/*.test.ts', '**/*.test.ts'],
    exclude: ['**/node_modules/**', '**/dist/**'],
    env: {
      DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/voyago',
      REDIS_URL: 'redis://localhost:6379',
      NODE_ENV: 'development',
      JWT_SECRET: 'test-secret-that-is-at-least-sixty-four-characters-long-for-tests!!',
      OTP_TEST_BYPASS_DESTINATIONS: '+10000000000,test@voyago.dev',
    },
  },
})
