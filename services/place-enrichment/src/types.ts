export interface PlaceEnrichmentJobData {
  mediaId: string
  candidate: ExtractionCandidate
}

/** Shape of a single candidate from ai_extractions.candidates JSONB array. */
export interface ExtractionCandidate {
  name: string
  name_specificity: 'exact' | 'area'
  category: string
  vibes: string[]
  city_hint: string | null
  country_hint: string | null
  lat_hint: number | null
  lng_hint: number | null
  confidence: number
  evidence: string
}

export interface PlaceDTO {
  id: string
  googlePlaceId: string | null
  osmId: string | null
  name: string
  shortDescription: string | null
  lat: number
  lng: number
  address: string | null
  city: string | null
  region: string | null
  country: string | null
  primaryCategory: string
  categories: string[]
  vibeTags: string[]
  popularity: number
  ratingAvg: number | null
  ratingCount: number | null
  priceTier: number | null
  openingHours: Record<string, unknown> | null
  durationMinutesTypical: number | null
  enrichedAt: string | null
  enrichmentSource: string | null
  images: PlaceImageDTO[]
}

export interface PlaceImageDTO {
  id: string
  url: string
  source: string
  isPrimary: boolean
}

/** Result from Google Places Text Search. */
export interface GooglePlaceResult {
  placeId: string
  name: string
  lat: number
  lng: number
  address: string | null
  city: string | null
  country: string | null
  ratingAvg: number | null
  ratingCount: number | null
  priceTier: number | null
  openingHours: Record<string, unknown> | null
  photoReferences: string[]
  types: string[]
}

/** Result from OSM Nominatim search. */
export interface OsmResult {
  osmId: string
  name: string
  lat: number
  lng: number
  address: string | null
  city: string | null
  country: string | null
  displayName: string
}
