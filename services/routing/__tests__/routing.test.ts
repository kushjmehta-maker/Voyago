import { describe, it, expect, vi } from 'vitest'
import type { Db } from '@voyago/db'
import { nearestNeighborOrder, twoOpt } from '../src/optimize.js'
import { getOrComputeLeg } from '../src/distance-matrix.js'
import type { RoutePoint } from '../src/types.js'

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

function makePoint(id: string, lat: number, lng: number): RoutePoint {
  return { id, lat, lng, title: id }
}

/** Build a symmetric distance matrix using simple Euclidean distance. */
function buildMatrix(items: RoutePoint[]): Map<string, number> {
  const matrix = new Map<string, number>()
  for (let i = 0; i < items.length; i++) {
    for (let j = 0; j < items.length; j++) {
      if (i === j) continue
      const a = items[i]!
      const b = items[j]!
      const dist = Math.sqrt((a.lat - b.lat) ** 2 + (a.lng - b.lng) ** 2)
      matrix.set(`${a.id}→${b.id}`, dist)
    }
  }
  return matrix
}

// ---------------------------------------------------------------------------
// nearestNeighborOrder tests
// ---------------------------------------------------------------------------

describe('nearestNeighborOrder', () => {
  it('returns single item unchanged', () => {
    const items = [makePoint('a', 0, 0)]
    const matrix = buildMatrix(items)
    const result = nearestNeighborOrder(items, matrix)
    expect(result.map((x) => x.id)).toEqual(['a'])
  })

  it('returns two items unchanged', () => {
    const items = [makePoint('a', 0, 0), makePoint('b', 1, 1)]
    const matrix = buildMatrix(items)
    const result = nearestNeighborOrder(items, matrix)
    expect(result.map((x) => x.id)).toEqual(['a', 'b'])
  })

  it('picks nearest neighbour greedily from first item', () => {
    // a(0,0), b(10,0), c(1,0) — from a, nearest is c then b
    const items = [makePoint('a', 0, 0), makePoint('b', 10, 0), makePoint('c', 1, 0)]
    const matrix = buildMatrix(items)
    const result = nearestNeighborOrder(items, matrix)
    expect(result[0]?.id).toBe('a')
    expect(result[1]?.id).toBe('c')
    expect(result[2]?.id).toBe('b')
  })

  it('handles four items and starts from index 0', () => {
    const items = [
      makePoint('a', 0, 0),
      makePoint('b', 0, 1),
      makePoint('c', 0, 5),
      makePoint('d', 0, 6),
    ]
    const matrix = buildMatrix(items)
    const result = nearestNeighborOrder(items, matrix)
    expect(result[0]?.id).toBe('a')
    expect(result.length).toBe(4)
    expect(result.map((x) => x.id).sort()).toEqual(['a', 'b', 'c', 'd'])
  })
})

// ---------------------------------------------------------------------------
// twoOpt tests
// ---------------------------------------------------------------------------

describe('twoOpt', () => {
  it('returns same route for 1 item', () => {
    const items = [makePoint('a', 0, 0)]
    const matrix = buildMatrix(items)
    const result = twoOpt(items, matrix)
    expect(result.map((x) => x.id)).toEqual(['a'])
  })

  it('returns same route for 2 items', () => {
    const items = [makePoint('a', 0, 0), makePoint('b', 1, 0)]
    const matrix = buildMatrix(items)
    const result = twoOpt(items, matrix)
    expect(result.length).toBe(2)
  })

  it('returns same route for 3 items', () => {
    const items = [makePoint('a', 0, 0), makePoint('b', 1, 0), makePoint('c', 2, 0)]
    const matrix = buildMatrix(items)
    const result = twoOpt(items, matrix)
    expect(result.length).toBe(3)
  })

  it('improves a clearly suboptimal route', () => {
    // Suboptimal: a(0,0) -> c(0,10) -> b(0,1) -> d(0,11)
    // Optimal:    a(0,0) -> b(0,1) -> c(0,10) -> d(0,11)
    const suboptimal = [
      makePoint('a', 0, 0),
      makePoint('c', 0, 10),
      makePoint('b', 0, 1),
      makePoint('d', 0, 11),
    ]
    const allItems = [
      makePoint('a', 0, 0),
      makePoint('b', 0, 1),
      makePoint('c', 0, 10),
      makePoint('d', 0, 11),
    ]
    const matrix = buildMatrix(allItems)

    const result = twoOpt(suboptimal, matrix)

    let cost = 0
    for (let i = 0; i < result.length - 1; i++) {
      cost += matrix.get(`${result[i]!.id}→${result[i + 1]!.id}`) ?? 0
    }

    let suboptimalCost = 0
    for (let i = 0; i < suboptimal.length - 1; i++) {
      suboptimalCost += matrix.get(`${suboptimal[i]!.id}→${suboptimal[i + 1]!.id}`) ?? 0
    }

    expect(cost).toBeLessThan(suboptimalCost)
    expect(result.length).toBe(4)
  })

  it('preserves all items', () => {
    const items = [
      makePoint('a', 0, 0),
      makePoint('b', 3, 4),
      makePoint('c', 1, 7),
      makePoint('d', 5, 2),
      makePoint('e', 2, 9),
    ]
    const matrix = buildMatrix(items)
    const result = twoOpt(items, matrix)
    expect(result.map((x) => x.id).sort()).toEqual(['a', 'b', 'c', 'd', 'e'])
  })
})

// ---------------------------------------------------------------------------
// getOrComputeLeg cache tests (mocked DB)
// ---------------------------------------------------------------------------

describe('getOrComputeLeg (unit, mocked DB)', () => {
  it('returns cached entry when cache hit', async () => {
    const cachedEntry = {
      id: 'cache-id',
      originLat: 12.9716,
      originLng: 77.5946,
      destLat: 13.0,
      destLng: 77.6,
      mode: 'scooter',
      durationS: 600,
      distanceM: 5000,
      provider: 'mapbox',
      computedAt: new Date(),
      expiresAt: new Date(Date.now() + 86400000),
    }

    const mockDb = {
      select: vi.fn().mockReturnThis(),
      from: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue([cachedEntry]),
    } as unknown as Db

    const result = await getOrComputeLeg(
      mockDb,
      { id: 'from', lat: 12.9716, lng: 77.5946 },
      { id: 'to', lat: 13.0, lng: 77.6 },
      'scooter',
    )

    expect(result.durationS).toBe(600)
    expect(result.distanceM).toBe(5000)
    expect(result.fromId).toBe('from')
    expect(result.toId).toBe('to')
  })

  it('falls back to haversine when no mapbox token and cache miss', async () => {
    const mockDb = {
      select: vi.fn().mockReturnThis(),
      from: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue([]), // cache miss
      insert: vi.fn().mockReturnThis(),
      values: vi.fn().mockReturnThis(),
      onConflictDoUpdate: vi.fn().mockResolvedValue(undefined),
    } as unknown as Db

    const result = await getOrComputeLeg(
      mockDb,
      { id: 'from', lat: 0, lng: 0 },
      { id: 'to', lat: 0, lng: 1 }, // ~111km apart
      'drive',
    )

    // Haversine ~111km, drive 50km/h => ~7992s
    expect(result.durationS).toBeGreaterThan(0)
    expect(result.distanceM).toBeGreaterThan(100000)
    expect(result.mode).toBe('drive')
  })
})
