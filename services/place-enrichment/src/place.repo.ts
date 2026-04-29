import { eq, and, isNull, sql } from 'drizzle-orm'
import type { Db } from '@voyago/db'
import { places, placeAliases, placeImages } from '@voyago/db'
import type { Place } from '@voyago/db'
import type { PlaceDTO, PlaceImageDTO, GooglePlaceResult, OsmResult } from './types.js'

// ---------------------------------------------------------------------------
// Mapper
// ---------------------------------------------------------------------------

function imagesToDTO(imgs: (typeof placeImages.$inferSelect)[]): PlaceImageDTO[] {
  return imgs.map((i) => ({
    id: i.id,
    url: i.url,
    source: i.source,
    isPrimary: i.isPrimary,
  }))
}

function toDTO(row: Place, images: (typeof placeImages.$inferSelect)[]): PlaceDTO {
  return {
    id: row.id,
    googlePlaceId: row.googlePlaceId ?? null,
    osmId: row.osmId ?? null,
    name: row.name,
    shortDescription: row.shortDescription ?? null,
    lat: row.lat,
    lng: row.lng,
    address: row.address ?? null,
    city: row.city ?? null,
    region: row.region ?? null,
    country: row.country ?? null,
    primaryCategory: row.primaryCategory,
    categories: row.categories ?? [],
    vibeTags: row.vibeTags ?? [],
    popularity: Number(row.popularity ?? 0),
    ratingAvg: row.ratingAvg != null ? Number(row.ratingAvg) : null,
    ratingCount: row.ratingCount ?? null,
    priceTier: row.priceTier ?? null,
    openingHours: row.openingHours as Record<string, unknown> | null,
    durationMinutesTypical: row.durationMinutesTypical ?? null,
    enrichedAt: row.enrichedAt ? row.enrichedAt.toISOString() : null,
    enrichmentSource: row.enrichmentSource ?? null,
    images: imagesToDTO(images),
  }
}

async function getImages(db: Db, placeId: string): Promise<(typeof placeImages.$inferSelect)[]> {
  return db.select().from(placeImages).where(eq(placeImages.placeId, placeId))
}

// ---------------------------------------------------------------------------
// Lookups
// ---------------------------------------------------------------------------

export async function findByGooglePlaceId(db: Db, googlePlaceId: string): Promise<PlaceDTO | null> {
  const [row] = await db
    .select()
    .from(places)
    .where(and(eq(places.googlePlaceId, googlePlaceId), isNull(places.deletedAt)))
    .limit(1)
  if (!row) return null
  return toDTO(row, await getImages(db, row.id))
}

export async function findByOsmId(db: Db, osmId: string): Promise<PlaceDTO | null> {
  const [row] = await db
    .select()
    .from(places)
    .where(and(eq(places.osmId, osmId), isNull(places.deletedAt)))
    .limit(1)
  if (!row) return null
  return toDTO(row, await getImages(db, row.id))
}

/**
 * Find a place within `radiusMeters` of (lat, lng) whose name trigram-matches
 * `name`. Used for dedup before inserting a new place.
 */
export async function findByProximityAndName(
  db: Db,
  name: string,
  lat: number,
  lng: number,
  radiusMeters = 50,
): Promise<PlaceDTO | null> {
  const rows = await db.execute<Place>(sql`
    SELECT * FROM places
    WHERE deleted_at IS NULL
      AND ST_DWithin(
        geo,
        ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography,
        ${radiusMeters}
      )
      AND similarity(name, ${name}) > 0.4
    ORDER BY similarity(name, ${name}) DESC
    LIMIT 1
  `)
  const row = rows[0]
  if (!row) return null
  return toDTO(row as Place, await getImages(db, (row as Place).id))
}

export async function findById(db: Db, id: string): Promise<PlaceDTO | null> {
  const [row] = await db
    .select()
    .from(places)
    .where(and(eq(places.id, id), isNull(places.deletedAt)))
    .limit(1)
  if (!row) return null
  return toDTO(row, await getImages(db, row.id))
}

// ---------------------------------------------------------------------------
// Trigram search
// ---------------------------------------------------------------------------

export async function searchPlaces(db: Db, query: string, limit = 20): Promise<PlaceDTO[]> {
  const rows = await db.execute<Place>(sql`
    SELECT * FROM places
    WHERE deleted_at IS NULL
      AND name % ${query}
    ORDER BY similarity(name, ${query}) DESC
    LIMIT ${limit}
  `)
  return Promise.all(
    Array.from(rows).map(async (row) =>
      toDTO(row as Place, await getImages(db, (row as Place).id)),
    ),
  )
}

// ---------------------------------------------------------------------------
// Create / Update
// ---------------------------------------------------------------------------

export async function createPlaceFromGoogle(
  db: Db,
  g: GooglePlaceResult,
  primaryCategory: string,
  vibes: string[],
): Promise<PlaceDTO> {
  const [row] = await db
    .insert(places)
    .values({
      googlePlaceId: g.placeId,
      name: g.name,
      lat: g.lat,
      lng: g.lng,
      address: g.address,
      city: g.city,
      country: g.country ?? null,
      primaryCategory,
      categories: [primaryCategory],
      vibeTags: vibes,
      ratingAvg: g.ratingAvg != null ? String(g.ratingAvg) : null,
      ratingCount: g.ratingCount,
      priceTier: g.priceTier,
      openingHours: g.openingHours,
      enrichedAt: new Date(),
      enrichmentSource: 'google',
    })
    .returning()

  // Persist primary photo
  if (g.photoReferences[0]) {
    await db.insert(placeImages).values({
      placeId: row!.id,
      url: g.photoReferences[0],
      source: 'google',
      isPrimary: true,
    })
  }

  return toDTO(row!, await getImages(db, row!.id))
}

export async function createPlaceFromOsm(
  db: Db,
  o: OsmResult,
  primaryCategory: string,
  vibes: string[],
): Promise<PlaceDTO> {
  const [row] = await db
    .insert(places)
    .values({
      osmId: o.osmId,
      name: o.name,
      lat: o.lat,
      lng: o.lng,
      address: o.address,
      city: o.city,
      country: o.country ?? null,
      primaryCategory,
      categories: [primaryCategory],
      vibeTags: vibes,
      enrichedAt: new Date(),
      enrichmentSource: 'osm',
    })
    .returning()

  return toDTO(row!, [])
}

export async function createUnverifiedPlace(
  db: Db,
  name: string,
  lat: number | null,
  lng: number | null,
  primaryCategory: string,
  vibes: string[],
): Promise<PlaceDTO> {
  const [row] = await db
    .insert(places)
    .values({
      name,
      lat: lat ?? 0,
      lng: lng ?? 0,
      primaryCategory,
      categories: [primaryCategory],
      vibeTags: vibes,
      enrichedAt: new Date(),
      enrichmentSource: 'manual',
    })
    .returning()

  return toDTO(row!, [])
}

export async function updatePlaceFromGoogle(
  db: Db,
  id: string,
  g: GooglePlaceResult,
): Promise<void> {
  await db
    .update(places)
    .set({
      ratingAvg: g.ratingAvg != null ? String(g.ratingAvg) : null,
      ratingCount: g.ratingCount,
      priceTier: g.priceTier,
      openingHours: g.openingHours,
      enrichedAt: new Date(),
      enrichmentSource: 'google',
    })
    .where(eq(places.id, id))
}

// ---------------------------------------------------------------------------
// Aliases
// ---------------------------------------------------------------------------

export async function upsertAlias(
  db: Db,
  placeId: string,
  alias: string,
  source: 'ocr' | 'caption' | 'user',
): Promise<void> {
  await db
    .insert(placeAliases)
    .values({ placeId, alias, source })
    .onConflictDoUpdate({
      target: [placeAliases.placeId, placeAliases.alias],
      set: { observedCount: sql`${placeAliases.observedCount} + 1` },
    })
}
