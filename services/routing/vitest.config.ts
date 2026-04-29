import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['**/__tests__/**/*.test.ts'],
    exclude: ['**/dist/**', '**/node_modules/**'],
    env: {
      DATABASE_URL:
        process.env['DATABASE_URL'] ?? 'postgresql://postgres:postgres@localhost:5432/voyago',
      MAPBOX_ACCESS_TOKEN: process.env['MAPBOX_ACCESS_TOKEN'] ?? '',
      ROUTING_DEFAULT_MODE: process.env['ROUTING_DEFAULT_MODE'] ?? 'scooter',
      NODE_ENV: 'development',
    },
  },
})
