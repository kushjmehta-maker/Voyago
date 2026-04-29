import type { Db } from '@voyago/db'
import type { ExtractionCandidate, PlaceDTO } from './types.js'
import {
  findByGooglePlaceId,
  findByOsmId,
  findByProximityAndName,
  createPlaceFromGoogle,
  createPlaceFromOsm,
  createUnverifiedPlace,
  updatePlaceFromGoogle,
  upsertAlias,
} from './place.repo.js'
import { findGooglePlace } from './google-places.js'
import { findOsmPlace } from './osm.js'

/** Map Google place types → our taxonomy category slugs. */
function googleTypesToCategory(types: string[]): string {
  const map: Record<string, string> = {
    beach: 'beach',
    cafe: 'cafe',
    restaurant: 'restaurant',
    food: 'restaurant',
    bar: 'bar',
    night_club: 'nightclub',
    museum: 'museum',
    park: 'park',
    campground: 'park',
    natural_feature: 'viewpoint',
    tourist_attraction: 'viewpoint',
    place_of_worship: 'temple',
    hindu_temple: 'temple',
    lodging: 'hotel',
    neighborhood: 'neighborhood',
    sublocality: 'neighborhood',
    locality: 'neighborhood',
    market: 'market',
  }
  for (const t of types) {
    const slug = map[t]
    if (slug) return slug
  }
  return 'other'
}

/**
 * Core enrichment function — implements the spec:
 *   1. Try Google Places (by place ID if we have it, else Text Search + dedup)
 *   2. OSM Nominatim fallback
 *   3. Unverified fallback (no external API response)
 */
export async function enrich(db: Db, candidate: ExtractionCandidate): Promise<PlaceDTO> {
  const vibes = candidate.vibes ?? []
  const primaryCategory = candidate.category || 'other'

  // ── 1. Google Places ────────────────────────────────────────────────────
  try {
    const g = await findGooglePlace(
      candidate.name,
      candidate.lat_hint,
      candidate.lng_hint,
      candidate.city_hint,
    )

    if (g) {
      // Dedup by google_place_id
      const existing = await findByGooglePlaceId(db, g.placeId)
      if (existing) {
        // Refresh data and record alias
        await updatePlaceFromGoogle(db, existing.id, g)
        await upsertAlias(db, existing.id, candidate.name, 'caption')
        return { ...existing, enrichmentSource: 'google' }
      }

      // Dedup by proximity + fuzzy name (catches different IDs for same place)
      const nearby = await findByProximityAndName(db, g.name, g.lat, g.lng)
      if (nearby) {
        await upsertAlias(db, nearby.id, candidate.name, 'caption')
        return nearby
      }

      const googleCategory = googleTypesToCategory(g.types)
      const created = await createPlaceFromGoogle(db, g, googleCategory, vibes)
      await upsertAlias(db, created.id, candidate.name, 'caption')
      return created
    }
  } catch {
    // Google quota / network error — fall through to OSM
  }

  // ── 2. OSM fallback ─────────────────────────────────────────────────────
  try {
    const o = await findOsmPlace(
      candidate.name,
      candidate.lat_hint,
      candidate.lng_hint,
      candidate.city_hint,
    )

    if (o) {
      // Dedup by osm_id
      const existing = await findByOsmId(db, o.osmId)
      if (existing) {
        await upsertAlias(db, existing.id, candidate.name, 'caption')
        return existing
      }

      // Proximity dedup
      const nearby = await findByProximityAndName(db, o.name, o.lat, o.lng)
      if (nearby) {
        await upsertAlias(db, nearby.id, candidate.name, 'caption')
        return nearby
      }

      const created = await createPlaceFromOsm(db, o, primaryCategory, vibes)
      await upsertAlias(db, created.id, candidate.name, 'caption')
      return created
    }
  } catch {
    // OSM network error — fall through to unverified
  }

  // ── 3. Unverified fallback ───────────────────────────────────────────────
  return createUnverifiedPlace(
    db,
    candidate.name,
    candidate.lat_hint,
    candidate.lng_hint,
    primaryCategory,
    vibes,
  )
}
