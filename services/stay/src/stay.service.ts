import type { Db } from '@voyago/db'
import { stays, affiliateEvents } from '@voyago/db'
import { eq } from 'drizzle-orm'
import { fetchStayCandidates } from './fetcher.js'
import { rankStay } from './ranker.js'
import { buildAffiliateUrl, buildTrackingId } from './affiliate-url.js'
import type { Partner } from './types.js'

interface ClusterCentroid {
  lat: number
  lng: number
  clusterIndex: number
}

async function getTripCentroids(db: Db, tripId: string): Promise<ClusterCentroid[]> {
  // Get centroids from trip_items + places geometry
  const rows = await db.execute<{ cluster_index: number; avg_lat: number; avg_lng: number }>(
    `SELECT 0 AS cluster_index,
            AVG(p.lat) AS avg_lat,
            AVG(p.lng) AS avg_lng
     FROM trip_items ti
     JOIN places p ON p.id = ti.place_id
     WHERE ti.trip_id = '${tripId}'
       AND p.lat IS NOT NULL
     LIMIT 1`,
  )
  if (rows.length === 0) return [{ lat: 0, lng: 0, clusterIndex: 0 }]
  const row = rows[0]
  if (!row) return [{ lat: 0, lng: 0, clusterIndex: 0 }]
  return [{ lat: Number(row.avg_lat), lng: Number(row.avg_lng), clusterIndex: 0 }]
}

async function getTripDates(
  db: Db,
  tripId: string,
): Promise<{ startDate: string | null; endDate: string | null }> {
  const rows = await db.execute<{ start_date: string | null; end_date: string | null }>(
    `SELECT start_date::text, end_date::text FROM trips WHERE id = '${tripId}' LIMIT 1`,
  )
  const row = rows[0]
  if (!row) return { startDate: null, endDate: null }
  return { startDate: row.start_date, endDate: row.end_date }
}

function toISODate(d: string | null): string {
  if (!d) {
    const dt = new Date()
    return dt.toISOString().slice(0, 10) ?? ''
  }
  return d.slice(0, 10) ?? ''
}

export async function fetchAndRankStays(
  db: Db,
  tripId: string,
  userVibes: string[],
  isPaidUser: boolean,
): Promise<void> {
  const centroids = await getTripCentroids(db, tripId)
  const dates = await getTripDates(db, tripId)
  const checkIn = toISODate(dates.startDate)
  const checkOut = toISODate(dates.endDate)
  const limit = isPaidUser ? 20 : 5

  // Remove old stays for this trip
  await db.delete(stays).where(eq(stays.tripId, tripId))

  for (const centroid of centroids) {
    const candidates = await fetchStayCandidates({
      centroidLat: centroid.lat,
      centroidLng: centroid.lng,
      checkIn,
      checkOut,
      limit,
    })

    const ranked = candidates
      .map((c) => {
        const { score } = rankStay({ candidate: c, centroid, userVibes })
        return { candidate: c, score }
      })
      .sort((a, b) => b.score - a.score)

    for (let pos = 0; pos < ranked.length; pos++) {
      const item = ranked[pos]
      if (!item) continue
      const { candidate, score } = item
      const affiliateUrl = buildAffiliateUrl(
        candidate.partner as Partner,
        candidate.partnerHotelId,
        checkIn,
        checkOut,
      )

      await db.insert(stays).values({
        tripId,
        clusterIndex: centroid.clusterIndex,
        partner: candidate.partner,
        partnerHotelId: candidate.partnerHotelId,
        name: candidate.name,
        lat: candidate.lat,
        lng: candidate.lng,
        address: candidate.address ?? null,
        starRating: candidate.starRating?.toString() ?? null,
        reviewScore: candidate.reviewScore?.toString() ?? null,
        reviewCount: candidate.reviewCount,
        priceInr: candidate.priceInr ?? null,
        affiliateUrl,
        thumbnailUrl: candidate.thumbnailUrl ?? null,
        vibeTags: candidate.vibeTags,
        rankScore: score.toFixed(4),
        rankPosition: pos,
      })
    }
  }
}

export async function getStaysForTrip(
  db: Db,
  tripId: string,
): Promise<(typeof stays.$inferSelect)[]> {
  return db.select().from(stays).where(eq(stays.tripId, tripId)).orderBy(stays.rankPosition)
}

export async function recordAffiliateEvent(
  db: Db,
  userId: string,
  tripId: string,
  stayId: string,
  eventType: 'impression' | 'click' | 'conversion',
): Promise<{ trackingId: string }> {
  const trackingId = buildTrackingId(userId, stayId, eventType)
  await db
    .insert(affiliateEvents)
    .values({
      userId,
      tripId,
      stayId,
      partner: 'unknown',
      eventType,
      trackingId,
      metadata: {},
    })
    .onConflictDoNothing()
  return { trackingId }
}
