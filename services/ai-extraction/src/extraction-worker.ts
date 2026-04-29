import type { Db } from '@voyago/db'
import { mediaAssets } from '@voyago/db'
import { eq } from 'drizzle-orm'
import { createWorker, createQueue, QUEUES } from '@voyago/queue'
import type { RedisOptions, Worker } from '@voyago/queue'
import type { AiExtractionJobData } from './types.js'
import {
  createPendingExtraction,
  markExtractionRunning,
  saveExtractionResult,
  markExtractionFailed,
  markMediaExtracting,
} from './extraction.repo.js'
import { callAiWorker } from './ai-worker-client.js'

export function startAiExtractionWorker(
  db: Db,
  connection: RedisOptions,
  aiWorkerUrl: string,
): Worker {
  const enrichmentQueue = createQueue(QUEUES.PLACE_ENRICHMENT, connection)

  const worker = createWorker<AiExtractionJobData>(
    QUEUES.AI_EXTRACTION,
    async (job) => {
      const { mediaId } = job.data

      // Fetch media row for context
      const [media] = await db
        .select()
        .from(mediaAssets)
        .where(eq(mediaAssets.id, mediaId))
        .limit(1)

      if (!media) return // deleted between enqueue and processing

      const extractionId = await createPendingExtraction(db, mediaId, 'extractor.v3')
      await markExtractionRunning(db, extractionId)
      await markMediaExtracting(db, mediaId)

      try {
        const result = await callAiWorker(aiWorkerUrl, {
          media_id: mediaId,
          source_url: media.sourceUrl,
          source: media.source,
          title: media.title ?? null,
          caption: media.caption ?? null,
          author_username: media.authorUsername ?? null,
          ocr_lines: null,
        })

        await saveExtractionResult(db, extractionId, result)

        // Enqueue one place-enrichment job per candidate
        if (result.status !== 'failed') {
          for (const candidate of result.candidates) {
            const jobId = `${mediaId}:${candidate.name}`
            await enrichmentQueue.add(
              'enrich',
              { mediaId, candidate },
              {
                jobId,
                attempts: 3,
                backoff: { type: 'exponential', delay: 5_000 },
              },
            )
          }
        }
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err)
        await markExtractionFailed(db, extractionId, reason)
        throw err // re-throw so BullMQ retries
      }
    },
    connection,
  )

  return worker
}
