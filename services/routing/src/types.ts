export type TravelMode = 'scooter' | 'drive' | 'walk'

export interface RoutePoint {
  id: string
  lat: number
  lng: number
  title: string
  startAt?: string | null // 'HH:MM'
  durationMinutes?: number | null
}

export interface DistanceLeg {
  fromId: string
  toId: string
  durationS: number
  distanceM: number
  mode: TravelMode
}

export interface OptimizedDay {
  items: RoutePoint[]
  legs: DistanceLeg[]
  totalTravelMinutes: number
}
