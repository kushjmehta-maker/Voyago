import type { Partner } from './types.js'
import { createHash } from 'crypto'

const AFFILIATE_TAGS = {
  booking_com: process.env['BOOKING_COM_AFFILIATE_ID'] ?? 'voyago',
  makemytrip: process.env['MMT_AFFILIATE_ID'] ?? 'voyago',
  agoda: process.env['AGODA_AFFILIATE_ID'] ?? 'voyago',
} as const

export function buildAffiliateUrl(
  partner: Partner,
  hotelId: string,
  checkIn: string,
  checkOut: string,
): string {
  const tag = AFFILIATE_TAGS[partner]
  switch (partner) {
    case 'booking_com':
      return `https://www.booking.com/hotel/in/${hotelId}.html?aid=${tag}&checkin=${checkIn}&checkout=${checkOut}`
    case 'makemytrip':
      return `https://www.makemytrip.com/hotels/hotel-details/?hotelId=${hotelId}&affid=${tag}&checkin=${checkIn}&checkout=${checkOut}`
    case 'agoda':
      return `https://www.agoda.com/hotel/${hotelId}?cid=${tag}&checkIn=${checkIn}&checkOut=${checkOut}`
  }
}

export function buildTrackingId(userId: string, stayId: string, eventType: string): string {
  return createHash('sha256')
    .update(`${userId}:${stayId}:${eventType}:${Date.now()}`)
    .digest('hex')
    .slice(0, 32)
}
