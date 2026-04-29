import type { StayRankInput } from './types.js'

function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371
  const dLat = ((b.lat - a.lat) * Math.PI) / 180
  const dLng = ((b.lng - a.lng) * Math.PI) / 180
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h))
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v))
}

function jaccardAffinity(userVibes: string[], placeVibes: string[]): number {
  if (userVibes.length === 0 || placeVibes.length === 0) return 0
  const u = new Set(userVibes)
  const p = new Set(placeVibes)
  let inter = 0
  for (const v of p) if (u.has(v)) inter++
  const union = u.size + p.size - inter
  return union === 0 ? 0 : inter / union
}

export interface RankResult {
  score: number
  distanceKm: number
}

export function rankStay(input: StayRankInput): RankResult {
  const distKm = haversineKm(input.candidate, input.centroid)
  const distScore = clamp01(1 - distKm / 20) // full score <0km, zero at 20km
  const reviewScore = clamp01((input.candidate.reviewScore ?? 0) / 10)
  const starScore = clamp01((input.candidate.starRating ?? 0) / 5)

  let priceScore = 0.5 // neutral when unknown
  if (input.candidate.priceInr !== undefined && input.budgetTierInr !== undefined) {
    priceScore = clamp01(1 - input.candidate.priceInr / input.budgetTierInr)
  }

  const affinity = jaccardAffinity(input.userVibes, input.candidate.vibeTags)

  const score =
    0.35 * distScore + 0.25 * reviewScore + 0.2 * starScore + 0.1 * priceScore + 0.1 * affinity

  return { score, distanceKm: distKm }
}
