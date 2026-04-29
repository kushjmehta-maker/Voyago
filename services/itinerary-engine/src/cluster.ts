import type { PlaceForTrip } from './types.js'

export interface Cluster {
  id: string
  places: PlaceForTrip[]
  centroid: { lat: number; lng: number }
}

const CLUSTER_RADIUS_KM = 25

/** Haversine distance in km between two lat/lng points. */
function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371
  const dLat = ((b.lat - a.lat) * Math.PI) / 180
  const dLng = ((b.lng - a.lng) * Math.PI) / 180
  const sinDLat = Math.sin(dLat / 2)
  const sinDLng = Math.sin(dLng / 2)
  const aVal =
    sinDLat * sinDLat +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * sinDLng * sinDLng
  return R * 2 * Math.atan2(Math.sqrt(aVal), Math.sqrt(1 - aVal))
}

function computeCentroid(places: PlaceForTrip[]): { lat: number; lng: number } {
  const lat = places.reduce((sum, p) => sum + p.lat, 0) / places.length
  const lng = places.reduce((sum, p) => sum + p.lng, 0) / places.length
  return { lat, lng }
}

/**
 * Groups places into geographic clusters using a greedy radius-based algorithm.
 * Each cluster's centroid is within CLUSTER_RADIUS_KM of all its members
 * (relative to the centroid at assignment time).
 */
export function clusterPlaces(places: PlaceForTrip[]): Cluster[] {
  if (places.length === 0) return []

  const clusters: Cluster[] = []
  let clusterIndex = 0

  for (const place of places) {
    // Try to find an existing cluster whose centroid is within the radius
    let assigned = false
    for (const cluster of clusters) {
      if (haversineKm(cluster.centroid, { lat: place.lat, lng: place.lng }) <= CLUSTER_RADIUS_KM) {
        cluster.places.push(place)
        // Recompute centroid after adding the new place
        cluster.centroid = computeCentroid(cluster.places)
        assigned = true
        break
      }
    }

    if (!assigned) {
      clusters.push({
        id: `cluster-${clusterIndex++}`,
        places: [place],
        centroid: { lat: place.lat, lng: place.lng },
      })
    }
  }

  return clusters
}
