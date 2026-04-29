import { eq } from 'drizzle-orm'
import type { Db } from '@voyago/db'
import { trips, tripDays, tripItems } from '@voyago/db'
import { getOrCreateProfile, scorePlace } from '@voyago/personalization-service'
import { getPlacesForTrip } from './places-for-trip.js'
import { clusterPlaces } from './cluster.js'
import { allocateDays, paceToCount } from './allocator.js'

/**
 * Builds (or rebuilds) the full itinerary for a trip:
 *   1. Load trip
 *   2. Default dates if missing (3 days from today)
 *   3. Fetch enriched places
 *   4. Cluster → allocate days → score → select top-N → inject meals
 *   5. Persist trip_days + trip_items
 *   6. Advance trip state to 'ready' (or 'failed' on empty places)
 */
export async function buildItinerary(db: Db, tripId: string): Promise<void> {
  // 1. Load trip
  const [trip] = await db.select().from(trips).where(eq(trips.id, tripId)).limit(1)
  if (!trip) return

  // 2. Determine date range
  let startDate: Date
  let endDate: Date

  if (trip.startDate && trip.endDate) {
    startDate = new Date(trip.startDate)
    endDate = new Date(trip.endDate)
  } else {
    startDate = new Date()
    endDate = new Date()
    endDate.setDate(endDate.getDate() + 2) // 3-day trip (today + 2)
  }

  const msPerDay = 86_400_000
  const totalDays = Math.max(
    1,
    Math.round((endDate.getTime() - startDate.getTime()) / msPerDay) + 1,
  )

  // 3. Fetch enriched places
  const places = await getPlacesForTrip(db, tripId)

  if (places.length === 0) {
    await db.update(trips).set({ state: 'failed' }).where(eq(trips.id, tripId))
    return
  }

  // 4. Get personalization profile for the trip owner
  const profile = await getOrCreateProfile(db, trip.ownerId)

  // 5. Cluster places
  const clusters = clusterPlaces(places)

  // 6. Allocate days to clusters
  const allocations = allocateDays(clusters, totalDays)

  // 7. Build days + items
  for (const allocation of allocations) {
    const { dayIndex, cluster } = allocation

    // Score every place in this cluster
    const scoredPlaces = cluster.places
      .map((place) => {
        const result = scorePlace({
          user: { vibes: profile.vibes, weightsOverride: null },
          place: {
            id: place.id,
            vibeTags: place.vibeTags,
            popularity: place.popularity,
            enrichedAt: place.enrichedAt,
            lat: place.lat,
            lng: place.lng,
          },
          reelMentions: 1,
          clusterCentroid: cluster.centroid,
        })
        return { place, score: result.score }
      })
      .sort((a, b) => b.score - a.score)

    // Take top N based on pace
    const topN = paceToCount(trip.pace)
    const selected = scoredPlaces.slice(0, topN)

    // Compute the calendar date for this day
    const dayDate = new Date(startDate)
    dayDate.setDate(dayDate.getDate() + dayIndex)
    const theDateStr = dayDate.toISOString().slice(0, 10) // YYYY-MM-DD

    // Insert trip_day (ignore if already exists)
    const insertedDays = await db
      .insert(tripDays)
      .values({
        tripId,
        dayIndex: dayIndex as unknown as never, // smallint — cast via drizzle
        theDate: theDateStr,
        clusterId: cluster.id,
      })
      .onConflictDoNothing()
      .returning({ id: tripDays.id })

    // If onConflictDoNothing swallowed the insert, re-fetch the existing row
    let dayId: string
    if (insertedDays.length > 0 && insertedDays[0]) {
      dayId = insertedDays[0].id
    } else {
      const [existingDay] = await db
        .select({ id: tripDays.id })
        .from(tripDays)
        .where(eq(tripDays.tripId, tripId))
        // We can't filter by dayIndex directly (smallint typing issue), use theDate
        .limit(50) // fetch all, filter in JS
      // Filter by dayIndex in JS
      const allDays = await db
        .select({ id: tripDays.id, dayIndex: tripDays.dayIndex })
        .from(tripDays)
        .where(eq(tripDays.tripId, tripId))
      const match = allDays.find((d) => d.dayIndex === dayIndex)
      if (match) {
        dayId = match.id
      } else if (existingDay) {
        dayId = existingDay.id
      } else {
        continue
      }
    }

    // Insert meal slots
    const meals = [
      { title: 'Breakfast', startAt: '08:00:00', position: 0 },
      { title: 'Lunch', startAt: '13:00:00', position: 50 },
      { title: 'Dinner', startAt: '19:00:00', position: 100 },
    ]

    for (const meal of meals) {
      await db
        .insert(tripItems)
        .values({
          tripId,
          dayId,
          kind: 'meal',
          title: meal.title,
          startAt: meal.startAt,
          position: meal.position,
        })
        .onConflictDoNothing()
    }

    // Insert place items
    for (let i = 0; i < selected.length; i++) {
      const entry = selected[i]
      if (!entry) continue
      const { place, score } = entry
      await db
        .insert(tripItems)
        .values({
          tripId,
          dayId,
          kind: 'place',
          title: place.name,
          placeId: place.id,
          position: 200 + i * 100,
          aiScore: score.toFixed(4),
        })
        .onConflictDoNothing()
    }
  }

  // 8. Advance trip state to ready
  await db.update(trips).set({ state: 'ready' }).where(eq(trips.id, tripId))
}
