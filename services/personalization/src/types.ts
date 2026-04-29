export type SignalType = 'view' | 'save' | 'remove' | 'click' | 'book_started' | 'book_completed'

export interface RecordSignalInput {
  placeId?: string | null
  category?: string | null
  vibes?: string[]
  signalType: SignalType
  tripId?: string | null
}

export interface PlaceSummary {
  id: string
  vibeTags: string[]
  popularity: number
  enrichedAt: string | null
  lat: number
  lng: number
}

export interface ClusterCentroid {
  lat: number
  lng: number
}

export interface ScoreInput {
  user: { vibes: string[]; weightsOverride?: string | null }
  place: PlaceSummary
  reelMentions: number
  clusterCentroid: ClusterCentroid
}

export interface ScoreBreakdown {
  affinity: number
  reelFreq: number
  popularity: number
  distancePenalty: number
  freshness: number
}

export interface ScoreResult {
  score: number
  breakdown: ScoreBreakdown
}

export interface PersonalizationWeights {
  affinity: number
  reelFreq: number
  popularity: number
  distancePenalty: number
  freshness: number
}

export interface ProfileDTO {
  userId: string
  vibes: string[]
  defaultPace: string
  defaultBudget: string
  globalSignalCount: number
}
