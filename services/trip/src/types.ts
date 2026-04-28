import '@voyago/auth-service' // side-effect: brings in FastifyRequest.user augmentation

export type TripState =
  | 'draft'
  | 'processing'
  | 'ready'
  | 'editing'
  | 'optimizing'
  | 'locked'
  | 'archived'
  | 'failed'

export type TripItemKind = 'place' | 'meal' | 'stay' | 'transit' | 'note' | 'custom'

export type TravelPace = 'relaxed' | 'balanced' | 'packed'

export type BudgetTier = 'backpacker' | 'comfortable' | 'premium' | 'luxury'

export interface TripItemDTO {
  id: string
  tripId: string
  dayId: string | null
  kind: TripItemKind
  position: number
  title: string
  startAt: string | null
  endAt: string | null
  pinned: boolean
  notes: string | null
  createdAt: string
  updatedAt: string
}

export interface TripDayDTO {
  id: string
  tripId: string
  dayIndex: number
  date: string | null
  notes: string | null
  items: TripItemDTO[]
}

export interface TripDTO {
  id: string
  ownerId: string
  title: string
  destination: string | null
  startDate: string | null
  endDate: string | null
  pace: TravelPace
  vibes: string[]
  budgetTier: BudgetTier
  state: TripState
  coverImageUrl: string | null
  isPublic: boolean
  totalItems: number
  totalReels: number
  days: TripDayDTO[]
  createdAt: string
  updatedAt: string
}

export interface TripSummaryDTO {
  id: string
  title: string
  state: TripState
  destination: string | null
  startDate: string | null
  endDate: string | null
  totalItems: number
  totalReels: number
  createdAt: string
  updatedAt: string
}

export interface TripCreateInput {
  title?: string | undefined
  destination?: string | undefined
  startDate?: string | undefined
  endDate?: string | undefined
  pace?: TravelPace | undefined
  vibes?: string[] | undefined
  budgetTier?: BudgetTier | undefined
}

export interface TripPatchInput {
  title?: string | undefined
  destination?: string | null | undefined
  startDate?: string | null | undefined
  endDate?: string | null | undefined
  pace?: TravelPace | undefined
  vibes?: string[] | undefined
  budgetTier?: BudgetTier | undefined
}

export interface TripItemInput {
  dayId: string
  kind: TripItemKind
  title: string
  startAt?: string | undefined
  endAt?: string | undefined
  notes?: string | undefined
  pinned?: boolean | undefined
}

export interface TripItemPatchInput {
  dayId?: string | null | undefined
  position?: number | undefined
  title?: string | undefined
  startAt?: string | null | undefined
  endAt?: string | null | undefined
  notes?: string | null | undefined
  pinned?: boolean | undefined
}
