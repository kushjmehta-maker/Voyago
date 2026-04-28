import { eq } from 'drizzle-orm'
import type { Db } from '@voyago/db'
import { aiExtractions, mediaAssets } from '@voyago/db'
import type { ExtractWorkerResponse } from './types.js'

export async function createPendingExtraction(
  db: Db,
  mediaId: string,
  modelVersion: string,
): Promise<string> {
  const [row] = await db
    .insert(aiExtractions)
    .values({ mediaId, status: 'pending', modelVersion })
    .returning({ id: aiExtractions.id })
  return row!.id
}

export async function markExtractionRunning(db: Db, extractionId: string): Promise<void> {
  await db
    .update(aiExtractions)
    .set({ status: 'running' })
    .where(eq(aiExtractions.id, extractionId))
}

export async function saveExtractionResult(
  db: Db,
  extractionId: string,
  result: ExtractWorkerResponse,
): Promise<void> {
  await db
    .update(aiExtractions)
    .set({
      status: result.status,
      modelVersion: result.model_version,
      inputHash: result.input_hash,
      candidates: result.candidates,
      vibeSignals: result.vibe_signals,
      costUsd: result.cost_usd != null ? String(result.cost_usd) : null,
      durationMs: result.duration_ms,
      failedReason: result.failed_reason ?? null,
    })
    .where(eq(aiExtractions.id, extractionId))
}

export async function markExtractionFailed(
  db: Db,
  extractionId: string,
  reason: string,
): Promise<void> {
  await db
    .update(aiExtractions)
    .set({ status: 'failed', failedReason: reason })
    .where(eq(aiExtractions.id, extractionId))
}

export async function findCachedExtraction(
  db: Db,
  inputHash: string,
): Promise<typeof aiExtractions.$inferSelect | null> {
  const [row] = await db
    .select()
    .from(aiExtractions)
    .where(eq(aiExtractions.inputHash, inputHash))
    .limit(1)
  return row ?? null
}

export async function markMediaExtracting(db: Db, mediaId: string): Promise<void> {
  await db.update(mediaAssets).set({ status: 'extracting' }).where(eq(mediaAssets.id, mediaId))
}
