import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['**/__tests__/**/*.test.ts'],
    exclude: ['**/dist/**', '**/node_modules/**'],
    env: {
      DATABASE_URL:
        process.env['DATABASE_URL'] ?? 'postgresql://postgres:postgres@localhost:5432/voyago',
      REDIS_URL: process.env['REDIS_URL'] ?? 'redis://localhost:6379',
      AI_WORKER_URL: process.env['AI_WORKER_URL'] ?? 'http://localhost:8000',
      NODE_ENV: 'development',
    },
  },
})
