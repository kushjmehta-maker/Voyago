import type { Cluster } from './cluster.js'

export interface DayAllocation {
  dayIndex: number
  cluster: Cluster
}

/**
 * Maps a travel pace string to a target number of places per day.
 */
export function paceToCount(pace: string): number {
  switch (pace) {
    case 'relaxed':
      return 3
    case 'packed':
      return 7
    default:
      return 5 // balanced
  }
}

/**
 * Allocates days to clusters proportionally by cluster size.
 * Larger clusters (more places) receive more days.
 * Every cluster gets at least 1 day.
 */
export function allocateDays(clusters: Cluster[], totalDays: number): DayAllocation[] {
  if (clusters.length === 0 || totalDays === 0) return []

  const totalPlaces = clusters.reduce((sum, c) => sum + c.places.length, 0)
  const allocations: DayAllocation[] = []
  let dayIndex = 0

  // Proportional allocation — ensure each cluster gets at least 1 day
  const rawShares = clusters.map((c) =>
    Math.max(1, Math.round((c.places.length / totalPlaces) * totalDays)),
  )

  // Clamp total so we don't exceed totalDays
  const totalAllocated = rawShares.reduce((a, b) => a + b, 0)
  const scale = totalDays / totalAllocated

  for (let i = 0; i < clusters.length; i++) {
    const cluster = clusters[i]!
    let days = Math.max(1, Math.round((rawShares[i] ?? 1) * scale))

    // For the last cluster consume whatever days remain
    if (i === clusters.length - 1) {
      days = Math.max(1, totalDays - dayIndex)
    }

    for (let d = 0; d < days && dayIndex < totalDays; d++) {
      allocations.push({ dayIndex: dayIndex++, cluster })
    }
  }

  return allocations
}
