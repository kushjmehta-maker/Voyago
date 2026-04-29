import type { Db } from '@voyago/db'
import { sql } from 'drizzle-orm'
import type { PlaceForTrip } from './types.js'

/**
 * Fetches all enriched places linked to a trip via:
 *   media_assets → ai_extractions → candidates (JSONB) → place_aliases → places
 */
export async function getPlacesForTrip(db: Db, tripId: string): Promise<PlaceForTrip[]> {
  const rows = await db.execute(sql`
    SELECT DISTINCT ON (p.id)
      p.id,
      p.name,
      p.lat,
      p.lng,
      p.primary_category,
      p.vibe_tags,
      p.popularity,
      p.enriched_at
    FROM media_assets ma
    JOIN ai_extractions ae
      ON ae.media_id = ma.id
      AND ae.status IN ('succeeded', 'partial')
    CROSS JOIN LATERAL jsonb_array_elements(ae.candidates) AS c
    JOIN place_aliases pa ON pa.alias = c->>'name'
    JOIN places p
      ON p.id = pa.place_id
      AND p.deleted_at IS NULL
    WHERE ma.trip_id = ${tripId}
  `)

  return Array.from(rows).map((row) => {
    const r = row as Record<string, unknown>
    return {
      id: r['id'] as string,
      name: r['name'] as string,
      lat: Number(r['lat']),
      lng: Number(r['lng']),
      primaryCategory: r['primary_category'] as string,
      vibeTags: (r['vibe_tags'] as string[] | null) ?? [],
      popularity: Number(r['popularity'] ?? 0),
      enrichedAt: (r['enriched_at'] as string | null) ?? null,
    }
  })
}
