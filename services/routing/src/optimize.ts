import type { Db } from '@voyago/db'
import { tripItems } from '@voyago/db'
import { eq } from 'drizzle-orm'
import { getOrComputeLeg } from './distance-matrix.js'
import type { RoutePoint, DistanceLeg, OptimizedDay, TravelMode } from './types.js'

// ---------------------------------------------------------------------------
// Nearest-neighbour seed
// ---------------------------------------------------------------------------

export function nearestNeighborOrder(
  items: RoutePoint[],
  matrix: Map<string, number>,
): RoutePoint[] {
  if (items.length <= 1) return [...items]

  const remaining = new Set(items.map((_, i) => i))
  const ordered: RoutePoint[] = []

  // Start from index 0 (first item is fixed as starting point)
  let currentIdx = 0
  remaining.delete(currentIdx)
  ordered.push(items[currentIdx]!)

  while (remaining.size > 0) {
    const current = ordered[ordered.length - 1]!
    let bestIdx = -1
    let bestDuration = Infinity

    for (const idx of remaining) {
      const candidate = items[idx]!
      const key = matrixKey(current.id, candidate.id)
      const duration = matrix.get(key) ?? Infinity
      if (duration < bestDuration) {
        bestDuration = duration
        bestIdx = idx
      }
    }

    if (bestIdx === -1) break
    remaining.delete(bestIdx)
    ordered.push(items[bestIdx]!)
    currentIdx = bestIdx
  }

  return ordered
}

// ---------------------------------------------------------------------------
// 2-opt swap improvement
// ---------------------------------------------------------------------------

export function twoOpt(
  route: RoutePoint[],
  matrix: Map<string, number>,
  maxIterations = 100,
): RoutePoint[] {
  if (route.length <= 3) return [...route]

  let improved = true
  let iterations = 0
  let best = [...route]

  while (improved && iterations < maxIterations) {
    improved = false
    iterations++

    for (let i = 0; i < best.length - 1; i++) {
      for (let j = i + 2; j < best.length; j++) {
        // Skip if j is last and i is 0 (would reverse entire route)
        if (i === 0 && j === best.length - 1) continue

        const a = best[i]!
        const aNext = best[i + 1]!
        const b = best[j]!
        const bNext = j + 1 < best.length ? best[j + 1] : null

        const currentCost =
          (matrix.get(matrixKey(a.id, aNext.id)) ?? 0) +
          (bNext !== null && bNext !== undefined ? (matrix.get(matrixKey(b.id, bNext.id)) ?? 0) : 0)

        const newCost =
          (matrix.get(matrixKey(a.id, b.id)) ?? 0) +
          (bNext !== null && bNext !== undefined
            ? (matrix.get(matrixKey(aNext.id, bNext.id)) ?? 0)
            : 0)

        if (newCost < currentCost) {
          // Reverse segment from i+1 to j
          const newRoute = [
            ...best.slice(0, i + 1),
            ...best.slice(i + 1, j + 1).reverse(),
            ...best.slice(j + 1),
          ]
          best = newRoute
          improved = true
        }
      }
    }
  }

  return best
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function matrixKey(fromId: string, toId: string): string {
  return `${fromId}→${toId}`
}

// ---------------------------------------------------------------------------
// Main: optimizeDay
// ---------------------------------------------------------------------------

export async function optimizeDay(
  db: Db,
  items: RoutePoint[],
  mode: TravelMode,
  mapboxToken?: string,
): Promise<OptimizedDay> {
  if (items.length === 0) {
    return { items: [], legs: [], totalTravelMinutes: 0 }
  }

  if (items.length === 1) {
    return { items: [...items], legs: [], totalTravelMinutes: 0 }
  }

  // Build full distance matrix (all pairs)
  const matrix = new Map<string, number>()
  const legCache = new Map<string, DistanceLeg>()

  for (let i = 0; i < items.length; i++) {
    for (let j = 0; j < items.length; j++) {
      if (i === j) continue
      const from = items[i]!
      const to = items[j]!
      const leg = await getOrComputeLeg(db, from, to, mode, mapboxToken)
      const key = matrixKey(from.id, to.id)
      matrix.set(key, leg.durationS)
      legCache.set(key, leg)
    }
  }

  // Nearest-neighbour seed
  const seeded = nearestNeighborOrder(items, matrix)

  // 2-opt improvement
  const optimized = twoOpt(seeded, matrix)

  // Build legs in order
  const legs: DistanceLeg[] = []
  let totalTravelS = 0

  for (let i = 0; i < optimized.length - 1; i++) {
    const from = optimized[i]!
    const to = optimized[i + 1]!
    const key = matrixKey(from.id, to.id)
    const leg = legCache.get(key)
    if (leg) {
      legs.push(leg)
      totalTravelS += leg.durationS
    }
  }

  const totalTravelMinutes = Math.round(totalTravelS / 60)

  // Persist travel times to DB
  for (let i = 0; i < optimized.length; i++) {
    const item = optimized[i]!
    const leg = legs[i]
    await db
      .update(tripItems)
      .set({
        travelMinutesToNext: leg ? Math.round(leg.durationS / 60) : null,
        travelMode: leg ? mode : null,
      })
      .where(eq(tripItems.id, item.id))
  }

  return { items: optimized, legs, totalTravelMinutes }
}
