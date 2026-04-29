import { eq, and, gt } from 'drizzle-orm'
import type { Db } from '@voyago/db'
import { routingCache } from '@voyago/db'
import type { DistanceLeg, TravelMode } from './types.js'

interface LatLng {
  id: string
  lat: number
  lng: number
}

// ---------------------------------------------------------------------------
// Haversine distance in metres
// ---------------------------------------------------------------------------

function haversineMetres(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6_371_000 // Earth radius in metres
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(a))
}

const SPEED_KMH: Record<TravelMode, number> = {
  scooter: 30,
  drive: 50,
  walk: 5,
}

function haversineLeg(
  from: LatLng,
  to: LatLng,
  mode: TravelMode,
): { durationS: number; distanceM: number } {
  const distanceM = Math.round(haversineMetres(from.lat, from.lng, to.lat, to.lng))
  const speedMs = (SPEED_KMH[mode] * 1000) / 3600
  const durationS = Math.round(distanceM / speedMs)
  return { durationS, distanceM }
}

// ---------------------------------------------------------------------------
// Mapbox profile mapping
// ---------------------------------------------------------------------------

function mapboxProfile(mode: TravelMode): string {
  if (mode === 'walk') return 'walking'
  return 'driving'
}

async function fetchMapboxLeg(
  from: LatLng,
  to: LatLng,
  mode: TravelMode,
  token: string,
): Promise<{ durationS: number; distanceM: number }> {
  const profile = mapboxProfile(mode)
  const url =
    `https://api.mapbox.com/directions/v5/mapbox/${profile}/` +
    `${from.lng},${from.lat};${to.lng},${to.lat}?access_token=${token}`

  const res = await fetch(url)
  if (!res.ok) {
    throw new Error(`Mapbox API error: ${res.status}`)
  }
  const json = (await res.json()) as {
    routes?: Array<{ duration: number; distance: number }>
  }
  const route = json.routes?.[0]
  if (!route) {
    throw new Error('Mapbox returned no routes')
  }
  return {
    durationS: Math.round(route.duration),
    distanceM: Math.round(route.distance),
  }
}

// ---------------------------------------------------------------------------
// Public: getOrComputeLeg
// ---------------------------------------------------------------------------

export async function getOrComputeLeg(
  db: Db,
  from: LatLng,
  to: LatLng,
  mode: TravelMode,
  mapboxToken?: string,
): Promise<DistanceLeg> {
  // Cache lookup — round coordinates to 6 decimal places for consistent keys
  const oLat = Math.round(from.lat * 1e6) / 1e6
  const oLng = Math.round(from.lng * 1e6) / 1e6
  const dLat = Math.round(to.lat * 1e6) / 1e6
  const dLng = Math.round(to.lng * 1e6) / 1e6

  const [cached] = await db
    .select()
    .from(routingCache)
    .where(
      and(
        eq(routingCache.originLat, oLat),
        eq(routingCache.originLng, oLng),
        eq(routingCache.destLat, dLat),
        eq(routingCache.destLng, dLng),
        eq(routingCache.mode, mode),
        gt(routingCache.expiresAt, new Date()),
      ),
    )
    .limit(1)

  if (cached) {
    return {
      fromId: from.id,
      toId: to.id,
      durationS: cached.durationS,
      distanceM: cached.distanceM,
      mode,
    }
  }

  // Compute
  let result: { durationS: number; distanceM: number }
  let provider = 'haversine'

  if (mapboxToken) {
    try {
      result = await fetchMapboxLeg(from, to, mode, mapboxToken)
      provider = 'mapbox'
    } catch {
      result = haversineLeg(from, to, mode)
    }
  } else {
    result = haversineLeg(from, to, mode)
  }

  // Persist with 7-day TTL
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
  await db
    .insert(routingCache)
    .values({
      originLat: oLat,
      originLng: oLng,
      destLat: dLat,
      destLng: dLng,
      mode,
      durationS: result.durationS,
      distanceM: result.distanceM,
      provider,
      expiresAt,
    })
    .onConflictDoUpdate({
      target: [
        routingCache.originLat,
        routingCache.originLng,
        routingCache.destLat,
        routingCache.destLng,
        routingCache.mode,
      ],
      set: {
        durationS: result.durationS,
        distanceM: result.distanceM,
        provider,
        computedAt: new Date(),
        expiresAt,
      },
    })

  return {
    fromId: from.id,
    toId: to.id,
    durationS: result.durationS,
    distanceM: result.distanceM,
    mode,
  }
}
