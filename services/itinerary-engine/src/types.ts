export interface ItineraryJobData {
  tripId: string
}

export interface PlaceForTrip {
  id: string
  name: string
  lat: number
  lng: number
  primaryCategory: string
  vibeTags: string[]
  popularity: number
  enrichedAt: string | null
}
