import type { GooglePlaceResult } from './types.js'

interface GoogleFindPlaceResponse {
  candidates?: Array<{
    place_id?: string
    name?: string
    geometry?: { location?: { lat?: number; lng?: number } }
    formatted_address?: string
    rating?: number
    user_ratings_total?: number
    price_level?: number
    opening_hours?: { periods?: unknown[]; weekday_text?: string[] }
    photos?: Array<{ photo_reference?: string }>
    types?: string[]
    [key: string]: unknown
  }>
  status?: string
  [key: string]: unknown
}

function buildPhotoUrl(ref: string, apiKey: string, maxWidth = 800): string {
  return `https://maps.googleapis.com/maps/api/place/photo?maxwidth=${maxWidth}&photoreference=${ref}&key=${apiKey}`
}

function extractCity(addressComponents: unknown): string | null {
  if (!Array.isArray(addressComponents)) return null
  for (const comp of addressComponents as Array<{
    long_name: string
    types: string[]
  }>) {
    if (comp.types.includes('locality')) return comp.long_name
    if (comp.types.includes('administrative_area_level_2')) return comp.long_name
  }
  return null
}

function extractCountry(addressComponents: unknown): string | null {
  if (!Array.isArray(addressComponents)) return null
  for (const comp of addressComponents as Array<{
    short_name: string
    types: string[]
  }>) {
    if (comp.types.includes('country')) return comp.short_name
  }
  return null
}

/**
 * Google Places Text Search — finds a place by name + optional lat/lng bias.
 * Returns null when GOOGLE_PLACES_API_KEY is not set (graceful degradation).
 */
export async function findGooglePlace(
  name: string,
  lat: number | null,
  lng: number | null,
  cityHint: string | null,
): Promise<GooglePlaceResult | null> {
  const apiKey = process.env['GOOGLE_PLACES_API_KEY']
  if (!apiKey) return null

  const query = cityHint ? `${name} ${cityHint}` : name
  const u = new URL('https://maps.googleapis.com/maps/api/place/findplacefromtext/json')
  u.searchParams.set('input', query)
  u.searchParams.set('inputtype', 'textquery')
  u.searchParams.set(
    'fields',
    'place_id,name,geometry,formatted_address,rating,user_ratings_total,price_level,opening_hours,photos,types,address_components',
  )
  if (lat != null && lng != null) {
    u.searchParams.set('locationbias', `circle:5000@${lat},${lng}`)
  }
  u.searchParams.set('key', apiKey)

  const res = await fetch(u.toString(), {
    headers: { 'User-Agent': 'voyago-api/1.0' },
    signal: AbortSignal.timeout(10_000),
  })

  if (!res.ok) {
    throw new Error(`Google Places API error: ${res.status} ${res.statusText}`)
  }

  const data = (await res.json()) as GoogleFindPlaceResponse
  const candidate = data.candidates?.[0]
  if (!candidate?.place_id) return null

  const placeLat = candidate.geometry?.location?.lat ?? lat
  const placeLng = candidate.geometry?.location?.lng ?? lng
  if (placeLat == null || placeLng == null) return null

  const photoRefs =
    candidate.photos
      ?.map((p) => (p.photo_reference ? buildPhotoUrl(p.photo_reference, apiKey) : null))
      .filter((u): u is string => u != null)
      .slice(0, 3) ?? []

  const hours = candidate.opening_hours
    ? (candidate.opening_hours as Record<string, unknown>)
    : null

  return {
    placeId: candidate.place_id,
    name: typeof candidate.name === 'string' ? candidate.name : name,
    lat: placeLat,
    lng: placeLng,
    address: typeof candidate.formatted_address === 'string' ? candidate.formatted_address : null,
    city: extractCity((candidate as Record<string, unknown>)['address_components']),
    country: extractCountry((candidate as Record<string, unknown>)['address_components']),
    ratingAvg: typeof candidate.rating === 'number' ? candidate.rating : null,
    ratingCount:
      typeof candidate.user_ratings_total === 'number' ? candidate.user_ratings_total : null,
    priceTier: typeof candidate.price_level === 'number' ? candidate.price_level : null,
    openingHours: hours,
    photoReferences: photoRefs,
    types: candidate.types ?? [],
  }
}
