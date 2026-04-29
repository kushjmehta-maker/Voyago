import type { PersonalizationWeights, ScoreInput, ScoreResult } from './types.js'

const DEFAULT_WEIGHTS: PersonalizationWeights = {
  affinity: 0.35,
  reelFreq: 0.25,
  popularity: 0.2,
  distancePenalty: 0.15,
  freshness: 0.05,
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v))
}

/**
 * Jaccard similarity between user vibes and place vibe tags.
 * Returns 0 when either set is empty.
 */
function userAffinity(userVibes: string[], placeVibes: string[]): number {
  if (userVibes.length === 0 || placeVibes.length === 0) return 0
  const userSet = new Set(userVibes)
  const placeSet = new Set(placeVibes)
  let intersection = 0
  for (const v of placeSet) {
    if (userSet.has(v)) intersection++
  }
  const union = userSet.size + placeSet.size - intersection
  return union === 0 ? 0 : intersection / union
}

/**
 * Exponential distance penalty — score drops as distance from centroid grows.
 * Returns 0 for <1km, approaches 1 at ~100km.
 */
function distancePenalty(
  place: { lat: number; lng: number },
  centroid: { lat: number; lng: number },
): number {
  const R = 6371 // km
  const dLat = ((place.lat - centroid.lat) * Math.PI) / 180
  const dLng = ((place.lng - centroid.lng) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((centroid.lat * Math.PI) / 180) *
      Math.cos((place.lat * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2
  const km = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return clamp01(km / 100)
}

/**
 * Freshness boost — places enriched in the last 30 days get a slight lift.
 */
function freshnessBoost(enrichedAt: string | null): number {
  if (!enrichedAt) return 0
  const ageMs = Date.now() - new Date(enrichedAt).getTime()
  const ageDays = ageMs / 86_400_000
  return clamp01(1 - ageDays / 30)
}

/**
 * Core scoring function.  All inputs must already be fetched and passed in
 * (no DB calls here) so results are deterministic and testable.
 */
export function scorePlace(input: ScoreInput): ScoreResult {
  const w: PersonalizationWeights = input.user.weightsOverride
    ? { ...DEFAULT_WEIGHTS, ...JSON.parse(input.user.weightsOverride) }
    : DEFAULT_WEIGHTS

  const aff = userAffinity(input.user.vibes, input.place.vibeTags)
  const freq = clamp01(input.reelMentions / 5)
  const pop = clamp01(input.place.popularity)
  const dist = distancePenalty(input.place, input.clusterCentroid)
  const fresh = freshnessBoost(input.place.enrichedAt)

  const score =
    w.affinity * aff +
    w.reelFreq * freq +
    w.popularity * pop -
    w.distancePenalty * dist +
    w.freshness * fresh

  return {
    score: Math.max(0, score),
    breakdown: {
      affinity: aff,
      reelFreq: freq,
      popularity: pop,
      distancePenalty: dist,
      freshness: fresh,
    },
  }
}
