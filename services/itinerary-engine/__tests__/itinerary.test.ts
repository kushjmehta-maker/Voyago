import { describe, it, expect } from 'vitest'
import { clusterPlaces } from '../src/cluster.js'
import { allocateDays, paceToCount } from '../src/allocator.js'
import type { PlaceForTrip } from '../src/types.js'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makePlace(id: string, lat: number, lng: number): PlaceForTrip {
  return {
    id,
    name: `Place ${id}`,
    lat,
    lng,
    primaryCategory: 'attraction',
    vibeTags: ['adventure'],
    popularity: 0.5,
    enrichedAt: null,
  }
}

// ---------------------------------------------------------------------------
// clusterPlaces
// ---------------------------------------------------------------------------

describe('clusterPlaces', () => {
  it('returns empty array for no places', () => {
    expect(clusterPlaces([])).toEqual([])
  })

  it('puts a single place in a single cluster', () => {
    const places = [makePlace('p1', 28.6139, 77.209)]
    const clusters = clusterPlaces(places)
    expect(clusters).toHaveLength(1)
    expect(clusters[0]!.places).toHaveLength(1)
  })

  it('groups nearby places into the same cluster', () => {
    // All within ~1km of each other (same city area)
    const places = [
      makePlace('p1', 28.6139, 77.209),
      makePlace('p2', 28.6148, 77.2095),
      makePlace('p3', 28.613, 77.2085),
    ]
    const clusters = clusterPlaces(places)
    expect(clusters).toHaveLength(1)
    expect(clusters[0]!.places).toHaveLength(3)
  })

  it('creates separate clusters for places >25km apart', () => {
    // Delhi (28.6, 77.2) and Mumbai (19.0, 72.8) are ~1400km apart
    const places = [makePlace('delhi', 28.6139, 77.209), makePlace('mumbai', 19.076, 72.8777)]
    const clusters = clusterPlaces(places)
    expect(clusters).toHaveLength(2)
  })

  it('assigns cluster ids in order', () => {
    const places = [makePlace('delhi', 28.6139, 77.209), makePlace('mumbai', 19.076, 72.8777)]
    const clusters = clusterPlaces(places)
    expect(clusters[0]!.id).toBe('cluster-0')
    expect(clusters[1]!.id).toBe('cluster-1')
  })

  it('centroid is updated when places are added to a cluster', () => {
    const p1 = makePlace('p1', 10.0, 10.0)
    const p2 = makePlace('p2', 10.1, 10.1) // ~15km away, same cluster
    const clusters = clusterPlaces([p1, p2])
    expect(clusters).toHaveLength(1)
    const { lat, lng } = clusters[0]!.centroid
    expect(lat).toBeCloseTo(10.05, 3)
    expect(lng).toBeCloseTo(10.05, 3)
  })
})

// ---------------------------------------------------------------------------
// allocateDays
// ---------------------------------------------------------------------------

describe('allocateDays', () => {
  it('returns empty for no clusters', () => {
    expect(allocateDays([], 5)).toEqual([])
  })

  it('returns empty for zero days', () => {
    const clusters = clusterPlaces([makePlace('p1', 28.6, 77.2)])
    expect(allocateDays(clusters, 0)).toEqual([])
  })

  it('allocates exactly totalDays allocations', () => {
    const places = [makePlace('p1', 28.6139, 77.209), makePlace('p2', 19.076, 72.8777)]
    const clusters = clusterPlaces(places)
    const allocations = allocateDays(clusters, 4)
    expect(allocations).toHaveLength(4)
  })

  it('every cluster gets at least one day', () => {
    const places = [
      makePlace('delhi', 28.6139, 77.209),
      makePlace('mumbai', 19.076, 72.8777),
      makePlace('bangalore', 12.9716, 77.5946),
    ]
    const clusters = clusterPlaces(places)
    expect(clusters).toHaveLength(3)
    const allocations = allocateDays(clusters, 3)
    const clusterIds = new Set(allocations.map((a) => a.cluster.id))
    expect(clusterIds.size).toBe(3)
  })

  it('dayIndex values are sequential starting from 0', () => {
    const places = [makePlace('p1', 28.6, 77.2), makePlace('p2', 19.0, 72.8)]
    const clusters = clusterPlaces(places)
    const allocations = allocateDays(clusters, 2)
    expect(allocations.map((a) => a.dayIndex)).toEqual([0, 1])
  })
})

// ---------------------------------------------------------------------------
// paceToCount
// ---------------------------------------------------------------------------

describe('paceToCount', () => {
  it('returns 3 for relaxed', () => expect(paceToCount('relaxed')).toBe(3))
  it('returns 5 for balanced', () => expect(paceToCount('balanced')).toBe(5))
  it('returns 7 for packed', () => expect(paceToCount('packed')).toBe(7))
  it('returns 5 for unknown pace', () => expect(paceToCount('unknown')).toBe(5))
})
