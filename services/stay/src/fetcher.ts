import type { StayCandidate, Partner } from './types.js'

interface FetchStaysInput {
  centroidLat: number
  centroidLng: number
  checkIn: string // YYYY-MM-DD
  checkOut: string
  limit: number
}

// Stub implementation — in production replace each branch with the real partner API call.
// Booking.com: POST https://supply-xml.booking.com/hotels/... (requires contract)
// MakeMyTrip: their B2B API (requires enrollment)
// Agoda: https://affiliates.agoda.com/api/... (PropSearch endpoint)
export async function fetchStayCandidates(input: FetchStaysInput): Promise<StayCandidate[]> {
  const candidates: StayCandidate[] = []
  const partners: Partner[] = ['booking_com', 'makemytrip', 'agoda']

  // Stub: generate realistic-looking candidates near the centroid
  for (let i = 0; i < input.limit; i++) {
    const partner = partners[i % 3] as Partner
    const latOffset = (Math.random() - 0.5) * 0.1
    const lngOffset = (Math.random() - 0.5) * 0.1
    const starRatingVal = ([3, 3.5, 4, 4.5, 5] as const)[i % 5]
    const vibeTagVal = (['beach', 'luxury', 'relaxed', 'adventure', 'nature'] as const)[i % 5]

    candidates.push({
      partnerHotelId: `stub-${partner}-${i}`,
      partner,
      name: `Hotel ${String.fromCharCode(65 + i)} (${partner})`,
      lat: input.centroidLat + latOffset,
      lng: input.centroidLng + lngOffset,
      reviewScore: 7 + Math.random() * 3,
      reviewCount: Math.floor(Math.random() * 2000) + 100,
      ...(starRatingVal !== undefined ? { starRating: starRatingVal } : {}),
      priceInr: 2000 + Math.floor(Math.random() * 8000),
      affiliateUrl: `https://example.com/hotel/${i}`,
      vibeTags: [vibeTagVal ?? 'relaxed'],
    })
  }

  return candidates
}
