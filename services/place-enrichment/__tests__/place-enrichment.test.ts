import { describe, it, expect, beforeAll, afterEach } from 'vitest'
import { eq, sql } from 'drizzle-orm'
import { createClient } from '@voyago/db'
import type { Db } from '@voyago/db'
import { places, placeAliases } from '@voyago/db'
import Fastify from 'fastify'
import {
  findByGooglePlaceId,
  findByOsmId,
  findByProximityAndName,
  createPlaceFromGoogle,
  createPlaceFromOsm,
  createUnverifiedPlace,
  upsertAlias,
  searchPlaces,
} from '../src/place.repo.js'
import { enrich } from '../src/enrich.js'
import { registerPlaceRoutes } from '../src/routes/place.route.js'
import type { ExtractionCandidate } from '../src/types.js'

// ---------------------------------------------------------------------------
// Availability check
// ---------------------------------------------------------------------------

const DB_URL = process.env['DATABASE_URL'] ?? 'postgresql://postgres:postgres@localhost:5432/voyago'

async function checkDb(): Promise<boolean> {
  const client = createClient(DB_URL)
  try {
    await client.execute(sql`SELECT 1`)
    return true
  } catch {
    return false
  }
}

const dbAvailable = await checkDb()

let db: Db
const testPlaceIds: string[] = []

beforeAll(async () => {
  if (!dbAvailable) return
  db = createClient(DB_URL)
})

afterEach(async () => {
  if (!dbAvailable) return
  try {
    for (const id of testPlaceIds) {
      await db.delete(placeAliases).where(eq(placeAliases.placeId, id))
      await db.delete(places).where(eq(places.id, id))
    }
    testPlaceIds.length = 0
  } catch {
    testPlaceIds.length = 0
  }
})

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function seedPlace(overrides?: Partial<typeof places.$inferInsert>) {
  const [row] = await db
    .insert(places)
    .values({
      name: 'Test Place',
      lat: 15.5,
      lng: 73.8,
      primaryCategory: 'beach',
      categories: ['beach'],
      vibeTags: [],
      enrichmentSource: 'manual',
      enrichedAt: new Date(),
      ...overrides,
    })
    .returning()
  testPlaceIds.push(row!.id)
  return row!
}

// ---------------------------------------------------------------------------
// place.repo — DB tests
// ---------------------------------------------------------------------------

describe.skipIf(!dbAvailable)('place.repo', () => {
  it('creates an unverified place and finds it by ID', async () => {
    const dto = await createUnverifiedPlace(db, 'Palolem Beach', 15.0, 74.0, 'beach', ['beaches'])
    testPlaceIds.push(dto.id)

    const found = await findByGooglePlaceId(db, dto.googlePlaceId ?? '__never')
    expect(found).toBeNull()

    const byId = (await db.select().from(places).where(eq(places.id, dto.id)).limit(1))[0]
    expect(byId?.name).toBe('Palolem Beach')
    expect(byId?.primaryCategory).toBe('beach')
  })

  it('creates a place from Google result and deduplicates by google_place_id', async () => {
    const gPlace = {
      placeId: `gid_test_${Date.now()}`,
      name: 'Anjuna Beach',
      lat: 15.574,
      lng: 73.74,
      address: 'Anjuna, Goa, India',
      city: 'Goa',
      country: 'IN',
      ratingAvg: 4.5,
      ratingCount: 200,
      priceTier: null,
      openingHours: null,
      photoReferences: [],
      types: ['beach'],
    }

    const created = await createPlaceFromGoogle(db, gPlace, 'beach', ['beaches', 'leisure'])
    testPlaceIds.push(created.id)

    // Second lookup should find same record
    const found = await findByGooglePlaceId(db, gPlace.placeId)
    expect(found?.id).toBe(created.id)
    expect(found?.enrichmentSource).toBe('google')
    expect(found?.ratingAvg).toBe(4.5)
  })

  it('creates a place from OSM result and deduplicates by osm_id', async () => {
    const osmPlace = {
      osmId: `osm_test_${Date.now()}`,
      name: 'Vagator Beach',
      lat: 15.61,
      lng: 73.74,
      address: 'Vagator, Goa',
      city: 'Goa',
      country: 'IN',
      displayName: 'Vagator Beach, Vagator, Goa, India',
    }

    const created = await createPlaceFromOsm(db, osmPlace, 'beach', ['beaches'])
    testPlaceIds.push(created.id)

    const found = await findByOsmId(db, osmPlace.osmId)
    expect(found?.id).toBe(created.id)
    expect(found?.enrichmentSource).toBe('osm')
  })

  it('upsertAlias increments observed_count on conflict', async () => {
    const place = await seedPlace()

    await upsertAlias(db, place.id, 'Thalassa Beach', 'caption')
    await upsertAlias(db, place.id, 'Thalassa Beach', 'caption')

    const [alias] = await db
      .select()
      .from(placeAliases)
      .where(eq(placeAliases.placeId, place.id))
      .limit(1)
    expect(alias?.observedCount).toBe(2)
  })

  it('searchPlaces returns results matching trigram query', async () => {
    const place = await seedPlace({ name: 'Chapora Fort Goa' })

    // Wait for gin index (should be immediate on local)
    const results = await searchPlaces(db, 'Chapora Fort', 5)
    const ids = results.map((r) => r.id)
    expect(ids).toContain(place.id)
  })

  it('findByProximityAndName returns a place within 50m with similar name', async () => {
    const place = await seedPlace({ name: 'Dudhsagar Falls', lat: 15.314, lng: 74.315 })

    // Exact same coordinates + similar name should match
    const found = await findByProximityAndName(db, 'Dudhsagar Falls', 15.314, 74.315)
    expect(found?.id).toBe(place.id)
  })

  it('findByProximityAndName returns null when name is too different', async () => {
    await seedPlace({ name: 'Calangute Beach', lat: 15.544, lng: 73.754 })

    // Completely different name at same coords should not match (similarity < 0.4)
    const found = await findByProximityAndName(db, 'Baga Market', 15.544, 73.754)
    expect(found).toBeNull()
  })
})

// ---------------------------------------------------------------------------
// enrich() — with mocked external APIs
// ---------------------------------------------------------------------------

describe.skipIf(!dbAvailable)('enrich()', () => {
  const candidate: ExtractionCandidate = {
    name: 'Morjim Beach',
    name_specificity: 'exact',
    category: 'beach',
    vibes: ['beaches', 'leisure'],
    city_hint: 'Goa',
    country_hint: 'IN',
    lat_hint: 15.634,
    lng_hint: 73.729,
    confidence: 0.9,
    evidence: 'Visible in caption',
  }

  it('falls through to unverified when both Google and OSM are unavailable', async () => {
    // No GOOGLE_PLACES_API_KEY set (vitest env), OSM points to non-existent URL
    process.env['OSM_NOMINATIM_URL'] = 'http://127.0.0.1:19999'

    const dto = await enrich(db, candidate)
    testPlaceIds.push(dto.id)

    expect(dto.name).toBe('Morjim Beach')
    expect(dto.enrichmentSource).toBe('manual')
    expect(dto.primaryCategory).toBe('beach')
  })
})

// ---------------------------------------------------------------------------
// HTTP routes
// ---------------------------------------------------------------------------

describe.skipIf(!dbAvailable)('GET /v1/places/:placeId', () => {
  it('returns 404 for unknown place', async () => {
    const app = Fastify()
    registerPlaceRoutes(app, { db })
    app.setErrorHandler((err, _req, reply) => {
      const status = (err as { httpStatus?: number }).httpStatus ?? err.statusCode ?? 500
      void reply
        .status(status)
        .send({ error: { code: (err as { code?: string }).code, message: err.message } })
    })

    const res = await app.inject({
      method: 'GET',
      url: '/v1/places/00000000-0000-0000-0000-000000000099',
    })
    expect(res.statusCode).toBe(404)
    const body = res.json<{ error: { code: string } }>()
    expect(body.error.code).toBe('place.not_found')
  })

  it('returns place by ID', async () => {
    const place = await seedPlace({ name: 'Route Test Place' })

    const app = Fastify()
    registerPlaceRoutes(app, { db })

    const res = await app.inject({
      method: 'GET',
      url: `/v1/places/${place.id}`,
    })
    expect(res.statusCode).toBe(200)
    const body = res.json<{ data: { id: string; name: string } }>()
    expect(body.data.id).toBe(place.id)
    expect(body.data.name).toBe('Route Test Place')
  })
})

describe.skipIf(!dbAvailable)('GET /v1/places/search', () => {
  it('returns 400 when q is missing', async () => {
    const app = Fastify()
    registerPlaceRoutes(app, { db })
    app.setErrorHandler((err, _req, reply) => {
      const status = (err as { httpStatus?: number }).httpStatus ?? err.statusCode ?? 500
      void reply
        .status(status)
        .send({ error: { code: (err as { code?: string }).code, message: err.message } })
    })

    const res = await app.inject({ method: 'GET', url: '/v1/places/search' })
    expect(res.statusCode).toBe(400)
  })

  it('returns matching places for a valid query', async () => {
    await seedPlace({ name: 'Arambol Sweet Lake' })

    const app = Fastify()
    registerPlaceRoutes(app, { db })

    const res = await app.inject({
      method: 'GET',
      url: '/v1/places/search?q=Arambol',
    })
    expect(res.statusCode).toBe(200)
    const body = res.json<{ data: Array<{ name: string }> }>()
    expect(body.data.length).toBeGreaterThan(0)
    expect(body.data[0]?.name).toContain('Arambol')
  })
})
