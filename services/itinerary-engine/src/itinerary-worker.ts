import type { Db } from '@voyago/db'
import { createWorker, QUEUES } from '@voyago/queue'
import type { RedisOptions, Worker } from '@voyago/queue'
import type { ItineraryJobData } from './types.js'
import { buildItinerary } from './build.js'

export function startItineraryWorker(db: Db, connection: RedisOptions): Worker {
  const worker = createWorker<ItineraryJobData>(
    QUEUES.TRIP_ITINERARY_REBUILD,
    async (job) => {
      const { tripId } = job.data
      await buildItinerary(db, tripId)
    },
    connection,
  )

  return worker
}
