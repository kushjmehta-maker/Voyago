import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['**/__tests__/**/*.test.ts'],
    exclude: ['**/dist/**', '**/node_modules/**'],
    env: {
      DATABASE_URL:
        process.env['DATABASE_URL'] ?? 'postgresql://postgres:postgres@localhost:5432/voyago',
      REDIS_URL: process.env['REDIS_URL'] ?? 'redis://localhost:6379',
      GOOGLE_PLACES_API_KEY: process.env['GOOGLE_PLACES_API_KEY'] ?? '',
      OSM_NOMINATIM_URL: process.env['OSM_NOMINATIM_URL'] ?? 'https://nominatim.openstreetmap.org',
      NODE_ENV: 'development',
    },
  },
})
