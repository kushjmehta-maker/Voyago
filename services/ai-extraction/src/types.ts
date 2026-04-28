export interface AiExtractionJobData {
  mediaId: string
}

export interface ExtractCandidate {
  name: string
  name_specificity: 'exact' | 'area'
  category: string
  vibes: string[]
  city_hint: string | null
  country_hint: string | null
  lat_hint: number | null
  lng_hint: number | null
  confidence: number
  evidence: string
}

export interface ExtractWorkerResponse {
  media_id: string
  model_version: string
  candidates: ExtractCandidate[]
  vibe_signals: Record<string, number>
  non_place_observations: string[]
  input_hash: string
  cost_usd: number | null
  duration_ms: number
  status: 'succeeded' | 'partial' | 'failed'
  failed_reason?: string | null
}
