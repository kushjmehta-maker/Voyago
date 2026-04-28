import type { Db } from '@voyago/db'
import { AppError } from '@voyago/shared-types'
import { getUser } from './user.js'

const FREE_MAX_TRIPS = 3

export async function assertCanCreateTrip(db: Db, userId: string): Promise<void> {
  const user = await getUser(db, userId)
  if (!user) {
    throw new AppError('auth.user.not_found', 404, 'User not found.')
  }
  if (user.plan === 'free' && user.tripsLifetimeCount >= FREE_MAX_TRIPS) {
    throw new AppError(
      'plan.limit.trips',
      403,
      `Free plan allows ${FREE_MAX_TRIPS} trips. Upgrade to create more.`,
    )
  }
}
