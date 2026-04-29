import type { Db } from '@voyago/db'
import { createWorker, QUEUES } from '@voyago/queue'
import type { RedisOptions, Worker } from '@voyago/queue'
import type { PlaceEnrichmentJobData } from './types.js'
import { enrich } from './enrich.js'

export function startPlaceEnrichmentWorker(db: Db, connection: RedisOptions): Worker {
  const worker = createWorker<PlaceEnrichmentJobData>(
    QUEUES.PLACE_ENRICHMENT,
    async (job) => {
      const { candidate } = job.data
      await enrich(db, candidate)
    },
    connection,
  )

  return worker
}
