import { createWorker, createQueue, QUEUES } from '@voyago/queue'
import type { RedisOptions } from '@voyago/queue'
import type { Db } from '@voyago/db'
import type { Worker } from '@voyago/queue'
import { findMediaById, updateMediaAfterFetch, markMediaFailed } from './media.repo.js'
import { fetchInstagramMeta } from './fetchers/instagram.js'
import { fetchYouTubeMeta } from './fetchers/youtube.js'

export interface MediaIngestJobData {
  mediaId: string
}

export function startMediaIngestWorker(db: Db, connection: RedisOptions): Worker {
  const aiExtractionQueue = createQueue(QUEUES.AI_EXTRACTION, connection)

  const worker = createWorker<MediaIngestJobData>(
    QUEUES.MEDIA_INGEST,
    async (job) => {
      const { mediaId } = job.data
      const media = await findMediaById(db, mediaId)

      if (!media) {
        // Row was deleted before worker ran — not an error
        return
      }

      try {
        let meta
        if (media.source === 'instagram') {
          meta = await fetchInstagramMeta(media.sourceUrl)
        } else if (media.source === 'youtube') {
          meta = await fetchYouTubeMeta(media.sourceId ?? '', media.sourceUrl)
        } else {
          // tiktok / manual not yet supported
          await markMediaFailed(db, mediaId, 'Unsupported source for auto-fetch.', media.retryCount)
          return
        }

        await updateMediaAfterFetch(db, mediaId, meta)

        // Enqueue AI extraction — best-effort, Redis unavailability is non-fatal
        try {
          await aiExtractionQueue.add(
            'extract',
            { mediaId },
            {
              jobId: `extract:${mediaId}`,
              attempts: 3,
              backoff: { type: 'exponential', delay: 10_000 },
            },
          )
        } catch {
          // Extraction can be triggered later via a manual retry mechanism
        }
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err)
        await markMediaFailed(db, mediaId, reason, (media.retryCount ?? 0) + 1)
        // Re-throw so BullMQ applies its retry/backoff policy
        throw err
      }
    },
    connection,
  )

  return worker
}
