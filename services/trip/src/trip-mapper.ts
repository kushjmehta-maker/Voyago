import type { Trip, TripDay, TripItem } from '@voyago/db'
import type {
  TripDTO,
  TripItemDTO,
  TripDayDTO,
  TripState,
  TravelPace,
  BudgetTier,
  TripItemKind,
} from './types.js'

export function buildItemDTO(item: TripItem): TripItemDTO {
  return {
    id: item.id,
    tripId: item.tripId,
    dayId: item.dayId,
    kind: item.kind as TripItemKind,
    position: item.position,
    title: item.title,
    startAt: item.startAt ?? null,
    endAt: item.endAt ?? null,
    pinned: item.pinned,
    notes: item.notes,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  }
}

export function buildDayDTO(day: TripDay, items: TripItem[]): TripDayDTO {
  return {
    id: day.id,
    tripId: day.tripId,
    dayIndex: day.dayIndex,
    date: day.theDate,
    notes: day.notes,
    items: items.map(buildItemDTO),
  }
}

export function buildTripDTO(trip: Trip, days: TripDay[], items: TripItem[] = []): TripDTO {
  const itemsByDayId = new Map<string | null, TripItem[]>()
  for (const item of items) {
    const list = itemsByDayId.get(item.dayId) ?? []
    list.push(item)
    itemsByDayId.set(item.dayId, list)
  }

  return {
    id: trip.id,
    ownerId: trip.ownerId,
    title: trip.title,
    destination: trip.destination,
    startDate: trip.startDate,
    endDate: trip.endDate,
    pace: trip.pace as TravelPace,
    vibes: trip.vibes ?? [],
    budgetTier: trip.budgetTier as BudgetTier,
    state: trip.state as TripState,
    coverImageUrl: trip.coverImageUrl,
    isPublic: trip.isPublic,
    totalItems: trip.totalItems,
    totalReels: trip.totalReels,
    days: days.map((d) => buildDayDTO(d, itemsByDayId.get(d.id) ?? [])),
    createdAt: trip.createdAt.toISOString(),
    updatedAt: trip.updatedAt.toISOString(),
  }
}
