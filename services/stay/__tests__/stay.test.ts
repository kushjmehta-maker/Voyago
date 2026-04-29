import { describe, it, expect } from 'vitest'
import { rankStay } from '../src/ranker.js'
import { buildAffiliateUrl, buildTrackingId } from '../src/affiliate-url.js'

describe('rankStay', () => {
  const centroid = { lat: 15.5, lng: 73.8 }

  it('penalises distant stays', () => {
    const near = rankStay({
      candidate: {
        partnerHotelId: '1',
        partner: 'booking_com',
        name: 'Near',
        lat: 15.51,
        lng: 73.81,
        reviewScore: 8,
        reviewCount: 100,
        starRating: 4,
        affiliateUrl: '',
        vibeTags: [],
      },
      centroid,
      userVibes: [],
    })
    const far = rankStay({
      candidate: {
        partnerHotelId: '2',
        partner: 'booking_com',
        name: 'Far',
        lat: 15.9,
        lng: 74.3,
        reviewScore: 8,
        reviewCount: 100,
        starRating: 4,
        affiliateUrl: '',
        vibeTags: [],
      },
      centroid,
      userVibes: [],
    })
    expect(near.score).toBeGreaterThan(far.score)
  })

  it('boosts vibe-matched stays', () => {
    const matched = rankStay({
      candidate: {
        partnerHotelId: '3',
        partner: 'agoda',
        name: 'Beach Hotel',
        lat: 15.5,
        lng: 73.8,
        reviewScore: 7.5,
        reviewCount: 200,
        affiliateUrl: '',
        vibeTags: ['beach', 'relaxed'],
      },
      centroid,
      userVibes: ['beach'],
    })
    const unmatched = rankStay({
      candidate: {
        partnerHotelId: '4',
        partner: 'agoda',
        name: 'City Hotel',
        lat: 15.5,
        lng: 73.8,
        reviewScore: 7.5,
        reviewCount: 200,
        affiliateUrl: '',
        vibeTags: ['business'],
      },
      centroid,
      userVibes: ['beach'],
    })
    expect(matched.score).toBeGreaterThan(unmatched.score)
  })

  it('returns score clamped between 0 and 1', () => {
    const { score } = rankStay({
      candidate: {
        partnerHotelId: '5',
        partner: 'makemytrip',
        name: 'Test',
        lat: 15.5,
        lng: 73.8,
        reviewScore: 10,
        reviewCount: 5000,
        starRating: 5,
        affiliateUrl: '',
        vibeTags: [],
      },
      centroid,
      userVibes: [],
    })
    expect(score).toBeGreaterThanOrEqual(0)
    expect(score).toBeLessThanOrEqual(1)
  })
})

describe('buildAffiliateUrl', () => {
  it('includes affiliate tag for booking.com', () => {
    const url = buildAffiliateUrl('booking_com', 'hotel-goa', '2026-06-01', '2026-06-03')
    expect(url).toContain('booking.com')
    expect(url).toContain('aid=')
    expect(url).toContain('checkin=2026-06-01')
  })

  it('includes affid for makemytrip', () => {
    const url = buildAffiliateUrl('makemytrip', 'mmt-123', '2026-06-01', '2026-06-03')
    expect(url).toContain('makemytrip.com')
    expect(url).toContain('affid=')
  })

  it('includes cid for agoda', () => {
    const url = buildAffiliateUrl('agoda', 'agoda-456', '2026-06-01', '2026-06-03')
    expect(url).toContain('agoda.com')
    expect(url).toContain('cid=')
  })
})

describe('buildTrackingId', () => {
  it('returns a 32-char hex string', () => {
    const id = buildTrackingId('user-1', 'stay-1', 'click')
    expect(id).toHaveLength(32)
    expect(id).toMatch(/^[0-9a-f]+$/)
  })
})
