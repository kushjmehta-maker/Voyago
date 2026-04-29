import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['**/__tests__/**/*.test.ts'],
    exclude: ['**/dist/**', '**/node_modules/**'],
    env: {
      DATABASE_URL:
        process.env['DATABASE_URL'] ?? 'postgresql://postgres:postgres@localhost:5432/voyago',
      NODE_ENV: 'development',
    },
  },
})
