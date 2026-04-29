import type { OsmResult } from './types.js'

interface NominatimResult {
  osm_id?: number | string
  display_name?: string
  name?: string
  lat?: string
  lon?: string
  address?: {
    city?: string
    town?: string
    village?: string
    county?: string
    country_code?: string
  }
  [key: string]: unknown
}

/**
 * OSM Nominatim search — free tier, no credentials required.
 * Returns null when result set is empty.
 */
export async function findOsmPlace(
  name: string,
  lat: number | null,
  lng: number | null,
  cityHint: string | null,
): Promise<OsmResult | null> {
  const baseUrl = process.env['OSM_NOMINATIM_URL'] ?? 'https://nominatim.openstreetmap.org'
  const userAgent = process.env['OSM_USER_AGENT'] ?? 'voyago-api/1.0 (ops@voyago.app)'

  const query = cityHint ? `${name}, ${cityHint}` : name
  const u = new URL(`${baseUrl}/search`)
  u.searchParams.set('q', query)
  u.searchParams.set('format', 'json')
  u.searchParams.set('limit', '1')
  u.searchParams.set('addressdetails', '1')
  if (lat != null && lng != null) {
    // Prefer results within 0.5 degrees of the hint
    u.searchParams.set('viewbox', `${lng - 0.5},${lat + 0.5},${lng + 0.5},${lat - 0.5}`)
    u.searchParams.set('bounded', '1')
  }

  const res = await fetch(u.toString(), {
    headers: { 'User-Agent': userAgent, 'Accept-Language': 'en' },
    signal: AbortSignal.timeout(8_000),
  })

  if (!res.ok) {
    throw new Error(`Nominatim error: ${res.status} ${res.statusText}`)
  }

  const results = (await res.json()) as NominatimResult[]
  const r = results[0]
  if (!r) return null

  const parsedLat = parseFloat(r.lat ?? '')
  const parsedLng = parseFloat(r.lon ?? '')
  if (isNaN(parsedLat) || isNaN(parsedLng)) return null

  const addr = r.address
  const city = addr?.city ?? addr?.town ?? addr?.village ?? addr?.county ?? cityHint ?? null
  const country = addr?.country_code?.toUpperCase() ?? null

  return {
    osmId: String(r.osm_id ?? ''),
    name: typeof r.name === 'string' && r.name ? r.name : name,
    lat: parsedLat,
    lng: parsedLng,
    address: typeof r.display_name === 'string' ? r.display_name : null,
    city,
    country: country?.length === 2 ? country : null,
    displayName: typeof r.display_name === 'string' ? r.display_name : name,
  }
}
