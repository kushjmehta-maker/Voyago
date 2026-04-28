import '@voyago/auth-service' // side-effect: brings in FastifyRequest.user augmentation

export type MediaSource = 'instagram' | 'youtube' | 'tiktok' | 'manual'
export type MediaStatus = 'pending' | 'fetched' | 'extracting' | 'enriched' | 'failed'

export interface MediaDTO {
  id: string
  tripId: string
  addedBy: string
  source: MediaSource
  sourceUrl: string
  sourceId: string | null
  title: string | null
  caption: string | null
  thumbnailUrl: string | null
  durationSeconds: number | null
  authorUsername: string | null
  status: MediaStatus
  failureReason: string | null
  retryCount: number
  createdAt: string
  updatedAt: string
}

export interface ParsedUrl {
  source: 'instagram' | 'youtube'
  sourceId: string
}

export interface FetchedMeta {
  title: string | null
  caption: string | null
  thumbnailUrl: string | null
  durationSeconds: number | null
  authorUsername: string | null
  rawMetadata: Record<string, unknown>
}
