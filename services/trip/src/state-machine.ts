import { AppError } from '@voyago/shared-types'
import type { TripState } from './types.js'

const transitions: Record<TripState, TripState[]> = {
  draft: ['processing', 'archived', 'failed'],
  processing: ['ready', 'failed'],
  ready: ['editing', 'optimizing', 'locked', 'archived'],
  editing: ['ready'],
  optimizing: ['ready'],
  locked: ['archived'],
  archived: [],
  failed: ['draft', 'archived'],
}

export function canTransition(from: TripState, to: TripState): boolean {
  return transitions[from].includes(to)
}

export function assertTransition(from: TripState, to: TripState): void {
  if (!canTransition(from, to)) {
    throw new AppError('trip.illegal_state', 409, `Cannot transition trip from ${from} to ${to}.`)
  }
}
