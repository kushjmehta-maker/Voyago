export type Partner = 'booking_com' | 'makemytrip' | 'agoda'

export interface StayCandidate {
  partnerHotelId: string
  partner: Partner
  name: string
  lat: number
  lng: number
  address?: string
  starRating?: number
  reviewScore?: number
  reviewCount: number
  priceInr?: number
  affiliateUrl: string
  thumbnailUrl?: string
  vibeTags: string[]
}

export interface StayRankInput {
  candidate: StayCandidate
  centroid: { lat: number; lng: number }
  userVibes: string[]
  budgetTierInr?: number // max nightly price user wants
}
